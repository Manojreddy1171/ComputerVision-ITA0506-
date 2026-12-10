import json

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin
from app.database.session import get_db
from app.models.entities import (
    ModelRegistry,
    Product,
    ProductCategory,
    Shelf,
    ShelfProductAssignment,
    Store,
    User,
)
from app.repositories.serializers import serialize_category, serialize_model_registry
from app.repositories.shelf_queries import build_shelf_detail, build_shelf_summary_list
from app.schemas.schemas import (
    CategoryOut,
    ModelRegistryCreate,
    ModelRegistryOut,
    ModelRegistryUpdate,
    ShelfAssignmentItem,
    ShelfCreate,
    ShelfDetailOut,
    ShelfSummaryOut,
    ShelfUpdate,
)

router = APIRouter(tags=["Shelves, Categories & Model Registry"])


@router.get("/api/categories", response_model=list[CategoryOut])
def list_categories(db: Session = Depends(get_db)):
    cats = db.query(ProductCategory).order_by(ProductCategory.id.asc()).all()
    return [serialize_category(c) for c in cats]


@router.get("/api/models", response_model=list[ModelRegistryOut])
def list_models(db: Session = Depends(get_db)):
    models = db.query(ModelRegistry).order_by(ModelRegistry.id.asc()).all()
    return [serialize_model_registry(m) for m in models]


@router.post("/api/models", response_model=ModelRegistryOut, status_code=status.HTTP_201_CREATED)
def create_model_entry(
    payload: ModelRegistryCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    if db.query(ModelRegistry).filter((ModelRegistry.name == payload.name) | (ModelRegistry.model_key == payload.model_key)).first():
        raise HTTPException(status_code=409, detail="Model with this name or model_key already exists.")

    model = ModelRegistry(
        name=payload.name,
        model_key=payload.model_key,
        framework=payload.framework,
        weights_path=payload.weights_path,
        supported_classes_json=json.dumps(payload.supported_classes),
        model_type=payload.model_type,
        is_active=True,
        notes=payload.notes,
    )
    db.add(model)
    db.commit()
    db.refresh(model)
    return serialize_model_registry(model)


@router.put("/api/models/{model_id}", response_model=ModelRegistryOut)
def update_model_entry(
    model_id: int,
    payload: ModelRegistryUpdate,
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    model = db.query(ModelRegistry).filter(ModelRegistry.id == model_id).first()
    if model is None:
        raise HTTPException(status_code=404, detail="Model registry entry not found.")

    if payload.name is not None:
        model.name = payload.name
    if payload.supported_classes is not None:
        model.supported_classes_json = json.dumps(payload.supported_classes)
    if payload.is_active is not None:
        model.is_active = payload.is_active
    if payload.notes is not None:
        model.notes = payload.notes

    db.commit()
    db.refresh(model)
    return serialize_model_registry(model)


@router.get("/api/shelves", response_model=list[ShelfSummaryOut])
def list_shelves(
    category: str | None = Query(default=None),
    search: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    sort_by: str = Query(default="shelf_code"),  # shelf_code | availability | revenue_risk
    include_archived: bool = Query(default=False),
    include_demo: bool = Query(default=True),
    db: Session = Depends(get_db),
):
    items = build_shelf_summary_list(db, include_archived=include_archived, include_demo=include_demo)

    if category and category != "all":
        items = [s for s in items if s.category_name.lower() == category.lower()]
    if status_filter and status_filter != "all":
        items = [s for s in items if s.health_status.lower() == status_filter.lower()]
    if search:
        q = search.strip().lower()
        items = [
            s
            for s in items
            if q in s.shelf_code.lower() or q in s.name.lower() or q in s.category_name.lower() or q in s.aisle_zone.lower()
        ]

    if sort_by == "availability":
        items.sort(key=lambda s: (s.availability_pct is None, s.availability_pct if s.availability_pct is not None else 999.0))
    elif sort_by == "revenue_risk":
        items.sort(key=lambda s: -s.estimated_revenue_loss)

    return items


@router.post("/api/shelves", response_model=ShelfDetailOut, status_code=status.HTTP_201_CREATED)
def create_shelf(
    payload: ShelfCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    code = payload.shelf_code.strip().upper()
    if db.query(Shelf).filter(Shelf.shelf_code.ilike(code)).first():
        raise HTTPException(status_code=409, detail=f"Shelf '{code}' already exists.")

    store = db.query(Store).first()
    if store is None:
        store = Store(store_code="STR-001", name="RetailVision Flagship Supermarket")
        db.add(store)
        db.flush()

    cat = db.query(ProductCategory).filter(ProductCategory.name.ilike(payload.category_name.strip())).first()
    if cat is None:
        slug = payload.category_name.strip().lower().replace(" ", "-").replace("&", "and")
        cat = ProductCategory(name=payload.category_name.strip(), slug=slug[:64], color_hex="#4F46E5")
        db.add(cat)
        db.flush()

    model_obj = None
    ai_supported = False
    if payload.model_id is not None:
        model_obj = db.query(ModelRegistry).filter(ModelRegistry.id == payload.model_id).first()
        if model_obj is None:
            raise HTTPException(status_code=404, detail="Assigned model not found.")
        ai_supported = model_obj.model_type == "custom"

    shelf = Shelf(
        store_id=store.id,
        shelf_code=code,
        name=payload.name.strip(),
        category_id=cat.id,
        category_name=cat.name,
        aisle_zone=payload.aisle_zone.strip(),
        floor_row=payload.floor_row,
        floor_col=payload.floor_col,
        model_id=model_obj.id if model_obj else None,
        ai_supported=ai_supported,
        status="active",
    )
    db.add(shelf)
    db.flush()

    if payload.product_ids:
        products = db.query(Product).filter(Product.id.in_(payload.product_ids)).all()
        for idx, prod in enumerate(products, start=1):
            db.add(
                ShelfProductAssignment(
                    shelf_id=shelf.id,
                    product_id=prod.id,
                    target_quantity=prod.target_stock_qty,
                    min_threshold=prod.min_stock_threshold,
                    display_order=idx,
                )
            )

    db.commit()
    detail = build_shelf_detail(db, code)
    if detail is None:
        raise HTTPException(status_code=500, detail="Failed to load newly created shelf.")
    return detail


@router.get("/api/shelves/{shelf_code}", response_model=ShelfDetailOut)
def get_shelf_detail(
    shelf_code: str,
    include_demo: bool = Query(default=True),
    db: Session = Depends(get_db),
):
    detail = build_shelf_detail(db, shelf_code, include_demo=include_demo)
    if detail is None:
        raise HTTPException(status_code=404, detail=f"Shelf '{shelf_code}' not found.")
    return detail


@router.put("/api/shelves/{shelf_code}", response_model=ShelfDetailOut)
def update_shelf(
    shelf_code: str,
    payload: ShelfUpdate,
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    shelf = db.query(Shelf).filter(Shelf.shelf_code.ilike(shelf_code.strip())).first()
    if shelf is None:
        raise HTTPException(status_code=404, detail=f"Shelf '{shelf_code}' not found.")

    updates = payload.model_dump(exclude_unset=True)
    if "category_name" in updates and updates["category_name"]:
        cat_name = updates["category_name"].strip()
        cat = db.query(ProductCategory).filter(ProductCategory.name.ilike(cat_name)).first()
        if cat is None:
            cat = ProductCategory(
                name=cat_name,
                slug=cat_name.lower().replace(" ", "-").replace("&", "and")[:64],
                color_hex="#4F46E5",
            )
            db.add(cat)
            db.flush()
        shelf.category_id = cat.id
        shelf.category_name = cat.name

    if "model_id" in updates:
        mid = updates["model_id"]
        if mid is None:
            shelf.model_id = None
            shelf.ai_supported = False
        else:
            model_obj = db.query(ModelRegistry).filter(ModelRegistry.id == mid).first()
            if model_obj is None:
                raise HTTPException(status_code=404, detail="Model registry entry not found.")
            shelf.model_id = model_obj.id
            shelf.ai_supported = updates.get("ai_supported", model_obj.model_type == "custom")

    for field in ("name", "aisle_zone", "floor_row", "floor_col", "status", "ai_supported"):
        if field in updates and updates[field] is not None and field != "category_name":
            setattr(shelf, field, updates[field])

    db.commit()
    detail = build_shelf_detail(db, shelf.shelf_code)
    assert detail is not None
    return detail


@router.put("/api/shelves/{shelf_code}/assignments", response_model=ShelfDetailOut)
def replace_shelf_assignments(
    shelf_code: str,
    items: list[ShelfAssignmentItem],
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    shelf = db.query(Shelf).filter(Shelf.shelf_code.ilike(shelf_code.strip())).first()
    if shelf is None:
        raise HTTPException(status_code=404, detail=f"Shelf '{shelf_code}' not found.")

    db.query(ShelfProductAssignment).filter(ShelfProductAssignment.shelf_id == shelf.id).delete()
    db.flush()

    for idx, item in enumerate(items, start=1):
        prod = db.query(Product).filter(Product.id == item.product_id).first()
        if prod is None:
            raise HTTPException(status_code=404, detail=f"Product #{item.product_id} not found.")
        db.add(
            ShelfProductAssignment(
                shelf_id=shelf.id,
                product_id=prod.id,
                target_quantity=item.target_quantity,
                min_threshold=item.min_threshold,
                display_order=idx,
            )
        )

    db.commit()
    detail = build_shelf_detail(db, shelf.shelf_code)
    assert detail is not None
    return detail


@router.delete("/api/shelves/{shelf_code}")
def archive_shelf(
    shelf_code: str,
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    shelf = db.query(Shelf).filter(Shelf.shelf_code.ilike(shelf_code.strip())).first()
    if shelf is None:
        raise HTTPException(status_code=404, detail=f"Shelf '{shelf_code}' not found.")

    shelf.status = "archived"
    db.commit()
    return {"message": f"Shelf {shelf.shelf_code} ({shelf.name}) archived."}

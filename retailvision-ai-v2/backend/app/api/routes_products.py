from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_admin
from app.database.session import get_db
from app.models.entities import Product, ProductCategory, SalesHistory, ShelfProductAssignment, User
from app.repositories.serializers import serialize_product
from app.schemas.schemas import ProductCreate, ProductOut, ProductUpdate
from app.services.detection import get_model_metadata
from app.services.revenue_analysis import resolve_hourly_demand

router = APIRouter(prefix="/api/products", tags=["Products"])


@router.get("", response_model=list[ProductOut])
def list_products(
    search: str | None = Query(default=None),
    category: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    model_supported: bool | None = Query(default=None),
    db: Session = Depends(get_db),
):
    query = db.query(Product).options(joinedload(Product.shelf_assignments).joinedload(ShelfProductAssignment.shelf))
    if search:
        like = f"%{search.strip()}%"
        query = query.filter((Product.name.ilike(like)) | (Product.sku.ilike(like)) | (Product.category.ilike(like)))
    if category and category != "all":
        query = query.filter(Product.category.ilike(category.strip()))
    if status_filter and status_filter != "all":
        query = query.filter(Product.status == status_filter)
    if model_supported is not None:
        query = query.filter(Product.is_model_supported.is_(model_supported))

    products = query.order_by(Product.is_model_supported.desc(), Product.id.asc()).all()
    results: list[ProductOut] = []
    for p in products:
        sales_count = db.query(SalesHistory).filter(SalesHistory.product_id == p.id).count()
        rate, _ = resolve_hourly_demand(db, p)
        results.append(serialize_product(p, derived_rate=rate, sales_count=sales_count))
    return results


@router.post("", response_model=ProductOut, status_code=status.HTTP_201_CREATED)
def create_product(
    payload: ProductCreate,
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    if db.query(Product).filter((Product.sku == payload.sku) | (Product.name == payload.name)).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A product with this SKU or name already exists.",
        )

    cat = db.query(ProductCategory).filter(ProductCategory.name.ilike(payload.category.strip())).first()
    meta = get_model_metadata()
    supported = payload.name in meta.get("supported_classes", []) and meta.get("model_mode") == "custom"

    product = Product(
        **payload.model_dump(),
        category_id=cat.id if cat else None,
        is_model_supported=supported,
    )
    db.add(product)
    db.commit()
    db.refresh(product)
    return serialize_product(product, derived_rate=product.default_hourly_demand, sales_count=0)


@router.put("/{product_id}", response_model=ProductOut)
def update_product(
    product_id: int,
    payload: ProductUpdate,
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    product = db.query(Product).filter(Product.id == product_id).first()
    if product is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found.")

    updates = payload.model_dump(exclude_unset=True)
    for k, v in updates.items():
        setattr(product, k, v)

    if "category" in updates and updates["category"]:
        cat = db.query(ProductCategory).filter(ProductCategory.name.ilike(updates["category"].strip())).first()
        product.category_id = cat.id if cat else product.category_id

    meta = get_model_metadata()
    product.is_model_supported = (
        product.name in meta.get("supported_classes", []) and meta.get("model_mode") == "custom"
    )

    db.commit()
    db.refresh(product)
    sales_count = db.query(SalesHistory).filter(SalesHistory.product_id == product.id).count()
    rate, _ = resolve_hourly_demand(db, product)
    return serialize_product(product, derived_rate=rate, sales_count=sales_count)


@router.delete("/{product_id}", status_code=status.HTTP_200_OK)
def delete_or_archive_product(
    product_id: int,
    hard_delete: bool = Query(default=False),
    db: Session = Depends(get_db),
    _admin: User = Depends(get_current_admin),
):
    product = db.query(Product).filter(Product.id == product_id).first()
    if product is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found.")

    if hard_delete:
        if product.is_model_supported:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Model-trained core classes cannot be permanently deleted; archive them instead.",
            )
        db.delete(product)
        db.commit()
        return {"message": f"Product '{product.name}' permanently deleted."}

    product.status = "archived"
    db.commit()
    return {"message": f"Product '{product.name}' archived safely."}

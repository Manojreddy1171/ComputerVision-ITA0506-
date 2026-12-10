import json
from datetime import UTC, datetime, timedelta

from app.core.config import settings
from app.core.logging_config import logger
from app.core.security import hash_password
from app.database.session import Base, SessionLocal, engine
from app.models.entities import (
    Alert,
    AppSettings,
    ModelRegistry,
    Product,
    ProductCategory,
    RestockingTask,
    RevenueEstimate,
    SalesHistory,
    Shelf,
    ShelfInspection,
    ShelfProductAssignment,
    StockAnalysisResult,
    Store,
    User,
)


def seed_baseline_demo_inspection(
    db,
    a3_shelf: Shelf,
    product_map: dict[str, Product],
    sample_img: str,
) -> None:
    """Create the single illustrative baseline inspection on Shelf A3 if empty."""
    now = datetime.now(UTC)
    demo_insp = ShelfInspection(
        inspection_code="DEMO-SEED-001",
        shelf_id=a3_shelf.id,
        shelf_code=a3_shelf.shelf_code,
        shelf_name=a3_shelf.name,
        inspection_type="ai_yolo",
        source_type="sample",
        original_filename="A3/critical_stock.jpg",
        original_image_path=sample_img,
        preprocessed_image_path=sample_img,
        annotated_image_path=sample_img,
        image_width=1280,
        image_height=960,
        file_size_kb=275.0,
        brightness_score=142.0,
        sharpness_score=185.0,
        image_quality_status="good",
        image_quality_warnings=json.dumps([]),
        model_mode="custom",
        model_name="Custom YOLOv8n (models/best.pt) — Demo Baseline",
        confidence_threshold=0.25,
        iou_threshold=0.45,
        preprocessing_enabled=True,
        hsv_refinement_enabled=True,
        total_detected_items=5,
        avg_confidence=0.84,
        overall_availability_pct=33.3,
        shelf_health_status="Critical",
        total_revenue_at_risk=680.0,
        total_profit_at_risk=210.0,
        highest_risk_product="Coke",
        currency="INR",
        is_demo_seed=True,
        notes="Illustrative Shelf A3 (Soft Drinks) baseline inspection (Coke: 2, Pepsi: 0, Sprite: 3).",
        created_at=now - timedelta(hours=2),
    )
    db.add(demo_insp)
    db.flush()

    seed_rows = [
        ("Coke", 2, 0.86, "Low Stock", 3, 2.0, 40.0, 28.0, 10.0, 8.0, 320.0, 96.0, "high", 1),
        ("Pepsi", 0, None, "Out of Stock", 5, 1.6, 35.0, 24.0, 8.0, 8.0, 280.0, 88.0, "medium", 2),
        ("Sprite", 3, 0.82, "Low Stock", 2, 1.0, 40.0, 27.0, 5.0, 2.0, 80.0, 26.0, "low", 3),
    ]
    for (
        pname, qty, conf, cond, shortage, rate, sp, cp,
        exp_d, unmet_d, rev_loss, prof_loss, rlevel, rank
    ) in seed_rows:
        prod = product_map[pname]
        avail_pct = min(round((qty / prod.min_stock_threshold) * 100.0, 1), 100.0)
        rec_qty = max(prod.target_stock_qty - qty, 0)
        msg = (
            f"[Shelf A3] Restock {pname} first (₹{rev_loss:.0f} projected revenue risk). Add {rec_qty} units."
            if rank == 1
            else f"[Shelf A3] Add {rec_qty} {pname} units to restore shelf target ({qty}/{prod.target_stock_qty})."
        )
        db.add(
            StockAnalysisResult(
                inspection_id=demo_insp.id,
                shelf_id=a3_shelf.id,
                product_id=prod.id,
                product_name=pname,
                detected_quantity=qty,
                target_quantity=prod.target_stock_qty,
                min_threshold=prod.min_stock_threshold,
                shortage_quantity=shortage,
                availability_pct=avail_pct,
                avg_confidence=conf,
                stock_condition=cond,
                recommended_restock_qty=rec_qty,
                recommendation_text=msg,
            )
        )
        db.add(
            RevenueEstimate(
                inspection_id=demo_insp.id,
                shelf_id=a3_shelf.id,
                product_id=prod.id,
                product_name=pname,
                detected_quantity=qty,
                selling_price_snapshot=sp,
                cost_price_snapshot=cp,
                hourly_demand_snapshot=rate,
                demand_source="demo_assumption",
                restocking_duration_hours=5.0,
                expected_demand=exp_d,
                unmet_demand=unmet_d,
                potential_revenue_loss=rev_loss,
                potential_profit_loss=prof_loss,
                protected_revenue_estimate=rev_loss,
                risk_level=rlevel,
                priority_rank=rank,
                is_reliable_estimate=True,
                reliability_note="Illustrative Shelf A3 demonstration baseline data.",
            )
        )
        db.add(
            RestockingTask(
                inspection_id=demo_insp.id,
                shelf_id=a3_shelf.id,
                shelf_code=a3_shelf.shelf_code,
                product_id=prod.id,
                product_name=pname,
                priority_rank=rank,
                shortage_quantity=shortage,
                recommended_quantity=rec_qty,
                revenue_at_risk=rev_loss,
                risk_level=rlevel,
                recommendation_message=msg,
                status="pending",
            )
        )
        if cond in ("Out of Stock", "Low Stock"):
            db.add(
                Alert(
                    inspection_id=demo_insp.id,
                    shelf_id=a3_shelf.id,
                    shelf_code=a3_shelf.shelf_code,
                    product_id=prod.id,
                    product_name=pname,
                    severity="critical" if cond == "Out of Stock" else "warning",
                    alert_type="stockout" if cond == "Out of Stock" else "low_stock",
                    title=f"[Demo Seed • Shelf A3] {pname} {cond}",
                    message=msg,
                    is_resolved=False,
                )
            )


def init_database() -> None:
    """Create tables if missing and seed store, 10 supermarket shelves, categories, models, catalog, and baseline inspection."""
    settings.uploads_path.mkdir(parents=True, exist_ok=True)
    settings.annotated_path.mkdir(parents=True, exist_ok=True)
    settings.reports_path.mkdir(parents=True, exist_ok=True)

    Base.metadata.create_all(bind=engine)

    db = SessionLocal()
    try:
        # 1. Seed default admin user
        admin = db.query(User).filter(User.username == settings.ADMIN_USERNAME).first()
        if admin is None:
            admin = User(
                username=settings.ADMIN_USERNAME,
                email="admin@retailvision.local",
                full_name="Store Administrator",
                role="admin",
                password_hash=hash_password(settings.ADMIN_PASSWORD),
                is_active=True,
            )
            db.add(admin)

        # 2. Seed default application settings
        app_settings = db.query(AppSettings).filter(AppSettings.id == 1).first()
        if app_settings is None:
            app_settings = AppSettings(id=1)
            db.add(app_settings)

        # 3. Seed flagship store
        store = db.query(Store).filter(Store.store_code == "STR-001").first()
        if store is None:
            store = Store(
                store_code="STR-001",
                name="RetailVision Flagship Supermarket",
                location="Main Indian Hypermarket Floor",
                currency_code="INR",
            )
            db.add(store)
        db.flush()

        # 4. Seed 10 supermarket product categories
        category_defs = [
            ("Snacks & Chips", "snacks-chips", "Packaged crisps, namkeen, and savory snacks", "#F59E0B"),
            ("Bread & Noodles", "bread-noodles", "Fresh sandwich loaves, instant noodles, and pasta", "#EA580C"),
            ("Soft Drinks", "soft-drinks", "Carbonated beverages and chilled cans (AI-supported shelf)", "#2563EB"),
            ("Biscuits & Cookies", "biscuits-cookies", "Cream cookies, butter biscuits, and tea-time biscuits", "#D97706"),
            ("Dairy Products", "dairy-products", "Milk, butter, cheese blocks, and fresh yogurt", "#0EA5E9"),
            ("Chocolates & Sweets", "chocolates-sweets", "Milk chocolates, wafer bars, and caramel confectionery", "#9333EA"),
            ("Rice & Grocery", "rice-grocery", "Basmati rice, lentils/dal, wheat flour, and sugar", "#16A34A"),
            ("Personal Care", "personal-care", "Bath soaps, toothpaste, and daily hair care", "#0D9488"),
            ("Household Products", "household-products", "Laundry detergent, dishwash bar/gel, and toilet cleaner", "#4F46E5"),
            ("Breakfast & Beverages", "breakfast-beverages", "Cornflakes, rolled oats, packaged tea, and coffee", "#E11D48"),
        ]
        category_map: dict[str, ProductCategory] = {}
        for cname, slug, desc, color_hex in category_defs:
            cat = db.query(ProductCategory).filter(ProductCategory.name == cname).first()
            if cat is None:
                cat = ProductCategory(name=cname, slug=slug, description=desc, color_hex=color_hex)
                db.add(cat)
                db.flush()
            category_map[cname] = cat

        # 5. Seed AI Model Registry entries
        beverage_model = db.query(ModelRegistry).filter(ModelRegistry.model_key == "yolov8n-beverages-v1").first()
        if beverage_model is None:
            beverage_model = ModelRegistry(
                name="Custom Beverage Shelf Detector (YOLOv8n)",
                model_key="yolov8n-beverages-v1",
                framework="Ultralytics YOLOv8n",
                weights_path="models/best.pt",
                supported_classes_json=json.dumps(["Coke", "Pepsi", "Sprite"]),
                model_type="custom",
                is_active=True,
                notes="Custom-trained 3-class beverage shelf model (models/best.pt) supporting Coke, Pepsi, and Sprite.",
            )
            db.add(beverage_model)

        coco_model = db.query(ModelRegistry).filter(ModelRegistry.model_key == "yolov8n-coco-fallback").first()
        if coco_model is None:
            coco_model = ModelRegistry(
                name="YOLOv8n Generic COCO Fallback (Demo Only)",
                model_key="yolov8n-coco-fallback",
                framework="Ultralytics YOLOv8n",
                weights_path="models/yolov8n.pt",
                supported_classes_json=json.dumps(["bottle", "cup"]),
                model_type="demo",
                is_active=True,
                notes="Generic COCO weights for fallback visualization only; does not identify retail brands.",
            )
            db.add(coco_model)

        world_model = db.query(ModelRegistry).filter(ModelRegistry.model_key == "yolov8s-worldv2-eval").first()
        if world_model is None:
            world_model = ModelRegistry(
                name="YOLOv8s-Worldv2 Open-Vocabulary (Benchmarked / Uncalibrated)",
                model_key="yolov8s-worldv2-eval",
                framework="Ultralytics YOLOWorld + CLIP",
                weights_path="models/yolov8s-worldv2.pt",
                supported_classes_json=json.dumps(["Zero-shot evaluation only (fine-tuning required for brand accuracy)"]),
                model_type="demo",
                is_active=False,
                notes="Locally benchmarked on A1 (0/24 detected) & A4 (6/18 detected). Requires labeled supermarket dataset fine-tuning before retail deployment.",
            )
            db.add(world_model)
        db.flush()

        sample_img = "samples/A3/critical_stock.jpg"
        if not (settings.samples_path / "A3" / "critical_stock.jpg").exists():
            first_sample = next(settings.samples_path.glob("*.jpg"), None)
            if first_sample:
                sample_img = f"samples/{first_sample.name}"

        # 6. Seed 10 initial supermarket shelves (A1 - A10)
        shelf_defs = [
            ("A1", "Snacks & Chips", "Snacks & Chips", "Aisle 1 • West", 1, 1, None, False, "samples/A1/low_stock.jpg"),
            ("A2", "Bread & Noodles", "Bread & Noodles", "Aisle 1 • East", 1, 2, None, False, "samples/A2/healthy_stock.jpg"),
            ("A3", "Soft Drinks", "Soft Drinks", "Aisle 2 • Cold Beverages", 1, 3, beverage_model.id, True, sample_img),
            ("A4", "Biscuits & Cookies", "Biscuits & Cookies", "Aisle 2 • Bakery Snacks", 1, 4, None, False, "samples/A4/low_stock.jpg"),
            ("A5", "Dairy Products", "Dairy Products", "Chilled Wall • North", 1, 5, None, False, None),
            ("A6", "Chocolates & Sweets", "Chocolates & Sweets", "Aisle 3 • Confectionery", 2, 1, None, False, None),
            ("A7", "Rice & Grocery", "Rice & Grocery", "Aisle 3 • Dry Staples", 2, 2, None, False, None),
            ("A8", "Personal Care", "Personal Care", "Aisle 4 • Health & Hygiene", 2, 3, None, False, None),
            ("A9", "Household Products", "Household Products", "Aisle 4 • Home Care", 2, 4, None, False, None),
            ("A10", "Breakfast & Beverages", "Breakfast & Beverages", "Aisle 5 • Morning Essentials", 2, 5, None, False, None),
        ]
        shelf_map: dict[str, Shelf] = {}
        for code, sname, cat_name, zone, row, col, mid, ai_sup, def_img in shelf_defs:
            shelf = db.query(Shelf).filter(Shelf.shelf_code == code).first()
            if shelf is None:
                shelf = Shelf(
                    store_id=store.id,
                    shelf_code=code,
                    name=sname,
                    category_id=category_map[cat_name].id,
                    category_name=cat_name,
                    aisle_zone=zone,
                    floor_row=row,
                    floor_col=col,
                    model_id=mid,
                    ai_supported=ai_sup,
                    default_image_path=def_img,
                    status="active",
                )
                db.add(shelf)
                db.flush()
            shelf_map[code] = shelf

        # 7. Seed realistic Indian supermarket products matching A1-A10 shelf matrix
        catalog_defs = [
            # A1: Snacks & Chips (Lay's, Kurkure, Doritos, Bingo)
            ("A1", "SNK-LAYS-01", "Lay's", "Snacks & Chips", 20.0, 14.0, 5, 6, 2.2, 4.0, False),
            ("A1", "SNK-KURK-02", "Kurkure", "Snacks & Chips", 20.0, 14.0, 5, 6, 2.0, 4.0, False),
            ("A1", "SNK-DORI-03", "Doritos", "Snacks & Chips", 50.0, 35.0, 5, 6, 1.4, 4.0, False),
            ("A1", "SNK-BING-04", "Bingo", "Snacks & Chips", 20.0, 14.0, 5, 6, 1.8, 4.0, False),
            # A2: Bread & Noodles (Bread, Maggi, YiPPee, Pasta)
            ("A2", "BRD-LOAF-01", "Bread", "Bread & Noodles", 45.0, 32.0, 5, 6, 2.6, 3.0, False),
            ("A2", "BRD-MAGG-02", "Maggi", "Bread & Noodles", 14.0, 10.0, 5, 6, 3.2, 4.0, False),
            ("A2", "BRD-YIPP-03", "YiPPee", "Bread & Noodles", 14.0, 10.0, 5, 6, 2.4, 4.0, False),
            ("A2", "BRD-PAST-04", "Pasta", "Bread & Noodles", 60.0, 42.0, 5, 6, 1.5, 5.0, False),
            # A3: Soft Drinks (Custom YOLO Supported: Coke, Pepsi, Sprite)
            ("A3", "BEV-COKE-330", "Coke", "Soft Drinks", 40.0, 28.0, 5, 6, 2.0, 5.0, True),
            ("A3", "BEV-PEPSI-330", "Pepsi", "Soft Drinks", 35.0, 24.0, 5, 6, 1.6, 5.0, True),
            ("A3", "BEV-SPRITE-330", "Sprite", "Soft Drinks", 40.0, 27.0, 5, 6, 1.0, 5.0, True),
            # A4: Biscuits & Cookies (Oreo, Good Day, Parle-G)
            ("A4", "BIS-OREO-01", "Oreo", "Biscuits & Cookies", 35.0, 24.0, 5, 6, 2.0, 4.0, False),
            ("A4", "BIS-GOOD-02", "Good Day", "Biscuits & Cookies", 20.0, 14.0, 5, 6, 2.2, 4.0, False),
            ("A4", "BIS-PARL-03", "Parle-G", "Biscuits & Cookies", 10.0, 7.0, 5, 6, 3.5, 4.0, False),
            # A5: Dairy Products (Milk, Butter, Cheese, Yogurt)
            ("A5", "DAI-MILK-01", "Milk", "Dairy Products", 65.0, 52.0, 5, 6, 3.0, 3.0, False),
            ("A5", "DAI-BUTT-02", "Butter", "Dairy Products", 55.0, 44.0, 5, 6, 1.8, 4.0, False),
            ("A5", "DAI-CHEE-03", "Cheese", "Dairy Products", 120.0, 92.0, 5, 6, 1.2, 5.0, False),
            ("A5", "DAI-YOGU-04", "Yogurt", "Dairy Products", 45.0, 33.0, 5, 6, 1.6, 4.0, False),
            # A6: Chocolates & Sweets (Dairy Milk, KitKat, 5 Star)
            ("A6", "CHC-DMIL-01", "Dairy Milk", "Chocolates & Sweets", 40.0, 28.0, 5, 6, 2.2, 5.0, False),
            ("A6", "CHC-KITK-02", "KitKat", "Chocolates & Sweets", 35.0, 24.0, 5, 6, 2.0, 5.0, False),
            ("A6", "CHC-5STR-03", "5 Star", "Chocolates & Sweets", 20.0, 14.0, 5, 6, 2.1, 5.0, False),
            # A7: Rice & Grocery (Rice, Dal, Flour, Sugar)
            ("A7", "GRC-RICE-01", "Rice", "Rice & Grocery", 280.0, 220.0, 5, 6, 1.0, 8.0, False),
            ("A7", "GRC-DAL-02", "Dal", "Rice & Grocery", 160.0, 125.0, 5, 6, 1.2, 8.0, False),
            ("A7", "GRC-FLOU-03", "Flour", "Rice & Grocery", 220.0, 175.0, 5, 6, 1.1, 8.0, False),
            ("A7", "GRC-SUGA-04", "Sugar", "Rice & Grocery", 55.0, 44.0, 5, 6, 1.8, 6.0, False),
            # A8: Personal Care (Dove, Colgate, Lux, Shampoo)
            ("A8", "PER-DOVE-01", "Dove", "Personal Care", 75.0, 54.0, 5, 6, 1.2, 6.0, False),
            ("A8", "PER-COLG-02", "Colgate", "Personal Care", 95.0, 68.0, 5, 6, 1.5, 6.0, False),
            ("A8", "PER-LUX-03", "Lux", "Personal Care", 45.0, 32.0, 5, 6, 1.4, 6.0, False),
            ("A8", "PER-SHAM-04", "Shampoo", "Personal Care", 190.0, 138.0, 5, 6, 0.9, 6.0, False),
            # A9: Household Products (Tide, Ariel, Vim, Harpic)
            ("A9", "HOM-TIDE-01", "Tide", "Household Products", 130.0, 96.0, 5, 6, 1.1, 6.0, False),
            ("A9", "HOM-ARIE-02", "Ariel", "Household Products", 210.0, 155.0, 5, 6, 0.9, 6.0, False),
            ("A9", "HOM-VIM-03", "Vim", "Household Products", 55.0, 39.0, 5, 6, 1.6, 5.0, False),
            ("A9", "HOM-HARP-04", "Harpic", "Household Products", 99.0, 72.0, 5, 6, 1.2, 6.0, False),
            # A10: Breakfast & Beverages (Cornflakes, Oats, Tea, Coffee)
            ("A10", "BRK-CORN-01", "Cornflakes", "Breakfast & Beverages", 185.0, 135.0, 5, 6, 1.2, 6.0, False),
            ("A10", "BRK-OATS-02", "Oats", "Breakfast & Beverages", 190.0, 140.0, 5, 6, 1.3, 6.0, False),
            ("A10", "BRK-TEA-03", "Tea", "Breakfast & Beverages", 140.0, 102.0, 5, 6, 1.8, 5.0, False),
            ("A10", "BRK-COFF-04", "Coffee", "Breakfast & Beverages", 260.0, 185.0, 5, 6, 1.0, 6.0, False),
        ]

        product_map: dict[str, Product] = {}
        order_counter: dict[str, int] = {}
        for shelf_code, sku, pname, cat_name, sp, cp, min_t, target, demand, restock_h, is_ai in catalog_defs:
            prod = db.query(Product).filter(Product.name == pname).first()
            if prod is None:
                prod = Product(
                    sku=sku,
                    name=pname,
                    category_id=category_map[cat_name].id,
                    category=cat_name,
                    selling_price=sp,
                    cost_price=cp,
                    min_stock_threshold=min_t,
                    target_stock_qty=target,
                    default_hourly_demand=demand,
                    restocking_duration_hours=restock_h,
                    is_model_supported=is_ai,
                    status="active",
                )
                db.add(prod)
                db.flush()
            product_map[pname] = prod

            shelf = shelf_map[shelf_code]
            existing_assign = (
                db.query(ShelfProductAssignment)
                .filter(ShelfProductAssignment.shelf_id == shelf.id, ShelfProductAssignment.product_id == prod.id)
                .first()
            )
            if existing_assign is None:
                order_counter[shelf_code] = order_counter.get(shelf_code, 0) + 1
                db.add(
                    ShelfProductAssignment(
                        shelf_id=shelf.id,
                        product_id=prod.id,
                        target_quantity=target,
                        min_threshold=min_t,
                        display_order=order_counter[shelf_code],
                    )
                )

        db.flush()

        # 8. Seed illustrative historical sales for A3 beverages
        if db.query(SalesHistory).count() == 0:
            now = datetime.now(UTC)
            sales_seed = [
                ("Coke", [(1, 16.0, 8.0), (2, 18.0, 8.0), (3, 14.0, 8.0)]),
                ("Pepsi", [(1, 12.8, 8.0), (2, 14.0, 8.0), (3, 11.6, 8.0)]),
                ("Sprite", [(1, 8.0, 8.0), (2, 9.0, 8.0), (3, 7.0, 8.0)]),
            ]
            for pname, entries in sales_seed:
                prod = product_map[pname]
                for days_ago, units, hrs in entries:
                    db.add(
                        SalesHistory(
                            product_id=prod.id,
                            recorded_date=now - timedelta(days=days_ago),
                            units_sold=units,
                            hours_observed=hrs,
                            derived_hourly_rate=round(units / hrs, 3),
                            source="demo_seed",
                            notes="Illustrative baseline sales record (demo seed)",
                        )
                    )

        # 9. Seed illustrative baseline shelf inspection on A3
        if db.query(ShelfInspection).count() == 0:
            seed_baseline_demo_inspection(db, shelf_map["A3"], product_map, sample_img)

        db.commit()
        logger.info("Multi-shelf database initialized cleanly (37 products across 10 shelves).")
    finally:
        db.close()

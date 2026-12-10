import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import app


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def _admin_headers(client: TestClient) -> dict:
    resp = client.post(
        "/api/auth/login",
        json={"username": settings.ADMIN_USERNAME, "password": settings.ADMIN_PASSWORD},
    )
    assert resp.status_code == 200
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_health_and_samples(client: TestClient):
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert body["model_mode"] in ("custom", "demo")

    s = client.get("/api/samples")
    assert s.status_code == 200
    assert len(s.json()["samples"]) >= 1


def test_dashboard_and_revenue_endpoints(client: TestClient):
    dash = client.get("/api/dashboard/summary")
    assert dash.status_code == 200
    d = dash.json()
    assert d["total_completed_inspections"] >= 1

    trends = client.get("/api/dashboard/trends")
    assert trends.status_code == 200
    assert len(trends.json()["points"]) >= 1

    calc = client.post(
        "/api/revenue/calculate",
        json={
            "restocking_duration_hours": 5,
            "items": [
                {
                    "product_name": "Coke",
                    "detected_quantity": 2,
                    "selling_price": 40,
                    "cost_price": 28,
                    "hourly_demand": 2.0,
                    "demand_source": "manual_config",
                    "is_reliable": True,
                }
            ],
        },
    )
    assert calc.status_code == 200
    assert calc.json()["total_estimated_revenue_loss"] == 320.0

    # Invalid financial input rejected with 422
    bad_calc = client.post(
        "/api/revenue/calculate",
        json={
            "restocking_duration_hours": 5,
            "items": [
                {
                    "product_name": "Coke",
                    "detected_quantity": 2,
                    "selling_price": -10,
                    "hourly_demand": 2.0,
                }
            ],
        },
    )
    assert bad_calc.status_code == 422

    scenarios = client.post("/api/revenue/scenarios", json={"durations": [2, 5, 12]})
    assert scenarios.status_code == 200
    assert len(scenarios.json()["scenarios"]) == 3


def test_auth_protection_and_product_crud(client: TestClient):
    # Unauthenticated mutation must fail
    unauth = client.post(
        "/api/products",
        json={"sku": "TEST-001", "name": "Unauth Drink", "selling_price": 30},
    )
    assert unauth.status_code == 401

    headers = _admin_headers(client)
    create_resp = client.post(
        "/api/products",
        headers=headers,
        json={
            "sku": "BEV-FANTA-TEST",
            "name": "Fanta Orange Test",
            "category": "Beverages",
            "selling_price": 40,
            "cost_price": 25,
            "min_stock_threshold": 5,
            "target_stock_qty": 8,
            "default_hourly_demand": 1.2,
            "restocking_duration_hours": 5,
            "status": "active",
        },
    )
    assert create_resp.status_code == 201
    prod = create_resp.json()
    # Adding catalog product must NOT falsely claim YOLO support
    assert prod["is_model_supported"] is False

    upd = client.put(
        f"/api/products/{prod['id']}",
        headers=headers,
        json={"selling_price": 45},
    )
    assert upd.status_code == 200
    assert upd.json()["selling_price"] == 45.0

    del_resp = client.delete(f"/api/products/{prod['id']}?hard_delete=true", headers=headers)
    assert del_resp.status_code == 200


def test_full_sample_shelf_inspection_and_reports(client: TestClient):
    headers = _admin_headers(client)
    samples = client.get("/api/samples").json()["samples"]
    sample_name = "shelf_all_brands_stocked.jpg" if any(s["name"] == "shelf_all_brands_stocked.jpg" for s in samples) else samples[0]["name"]

    analyze_resp = client.post(
        "/api/inspections/analyze",
        data={
            "sample_name": sample_name,
            "source_type": "sample",
            "confidence_threshold": "0.25",
            "iou_threshold": "0.45",
            "preprocessing_enabled": "true",
            "hsv_refinement_enabled": "true",
            "restocking_duration_hours": "5",
            "notes": "Automated pytest integration check",
        },
    )
    assert analyze_resp.status_code == 201
    detail = analyze_resp.json()
    insp_id = detail["id"]

    if sample_name == "shelf_all_brands_stocked.jpg" and detail["model_mode"] == "custom":
        assert detail["total_detected_items"] == 48

    # Verify history & detail endpoints
    hist = client.get("/api/inspections?page=1&page_size=10")
    assert hist.status_code == 200
    assert any(item["id"] == insp_id for item in hist.json()["items"])

    get_one = client.get(f"/api/inspections/{insp_id}")
    assert get_one.status_code == 200
    detail_payload = get_one.json()
    assert detail_payload["preprocessed_image_url"].startswith("/api/media/uploads/")
    prep_media = client.get(detail_payload["preprocessed_image_url"])
    orig_media = client.get(detail_payload["original_image_url"])
    assert prep_media.status_code == 200
    assert orig_media.status_code == 200
    assert prep_media.content != orig_media.content

    # Path traversal protection
    trav = client.get("/api/media/uploads/..%2F..%2F.env.example")
    assert trav.status_code == 404

    # Invalid file upload rejected cleanly
    bad_upload = client.post(
        "/api/inspections/analyze",
        files={"file": ("bad.txt", b"not an image", "text/plain")},
    )
    assert bad_upload.status_code == 400

    # Verify CSV and PDF report generation
    csv_r = client.get(f"/api/reports/{insp_id}?format=csv")
    assert csv_r.status_code == 200
    assert b"RetailVision AI" in csv_r.content

    pdf_r = client.get(f"/api/reports/{insp_id}?format=pdf")
    assert pdf_r.status_code == 200
    assert pdf_r.content.startswith(b"%PDF")

    # Clean up test inspection
    del_r = client.delete(f"/api/inspections/{insp_id}", headers=headers)
    assert del_r.status_code == 200


def test_multi_shelf_isolation_manual_audit_and_reports(client: TestClient):
    headers = _admin_headers(client)

    # 1. Verify initial 10 supermarket shelves (A1 - A10)
    shelves_r = client.get("/api/shelves")
    assert shelves_r.status_code == 200
    shelves = shelves_r.json()
    codes = {s["shelf_code"] for s in shelves}
    for expected in [f"A{i}" for i in range(1, 11)]:
        assert expected in codes

    by_code = {s["shelf_code"]: s for s in shelves}
    assert by_code["A3"]["ai_supported"] is True
    assert by_code["A1"]["ai_supported"] is False
    assert by_code["A1"]["health_status"] == "Not Inspected"

    # 2. Reject AI image scan on unsupported shelf A1 cleanly
    samples = client.get("/api/samples").json()["samples"]
    sample_name = samples[0]["name"]
    bad_ai = client.post(
        "/api/inspections/analyze",
        data={"shelf_code": "A1", "sample_name": sample_name, "source_type": "sample"},
    )
    assert bad_ai.status_code == 422

    # 3. Record Manual Stock Audit on A1 and verify A2 stays unaffected
    a1_detail = client.get("/api/shelves/A1").json()
    a1_items = a1_detail["assigned_products"]
    assert len(a1_items) >= 2
    audit_payload = {
        "shelf_code": "A1",
        "notes": "Pytest manual audit check",
        "items": [
            {"product_id": p["product_id"], "verified_quantity": 1 if idx == 0 else p["target_quantity"]}
            for idx, p in enumerate(a1_items)
        ],
    }
    audit_r = client.post("/api/inspections/manual-audit", json=audit_payload)
    assert audit_r.status_code == 201
    audit_data = audit_r.json()
    assert audit_data["shelf_code"] == "A1"
    assert audit_data["inspection_type"] == "manual_audit"

    a1_after = client.get("/api/shelves/A1").json()
    a2_after = client.get("/api/shelves/A2").json()
    assert a1_after["health_status"] in ("Low Stock", "Critical")
    assert a2_after["health_status"] == "Not Inspected"

    # 4. Verify Store Dashboard aggregates latest per shelf without duplicate counting
    dash_1 = client.get("/api/dashboard/summary").json()
    assert dash_1["total_shelves"] >= 10
    assert dash_1["inspected_shelves"] >= 2
    rev_before_rescan = dash_1["total_estimated_revenue_at_risk"]

    # Run 2 back-to-back AI scans on A3 and confirm A3's revenue isn't double-counted in store total
    scan_ids = []
    for _ in range(2):
        sc = client.post(
            "/api/inspections/analyze",
            data={"shelf_code": "A3", "sample_name": sample_name, "source_type": "sample"},
        )
        assert sc.status_code == 201
        scan_ids.append(sc.json()["id"])

    dash_2 = client.get("/api/dashboard/summary").json()
    shelves_sum = round(sum(s["estimated_revenue_loss"] for s in dash_2["shelves"]), 2)
    assert dash_2["total_estimated_revenue_at_risk"] == shelves_sum
    assert rev_before_rescan >= 0

    import uuid

    dyn_code = f"B{uuid.uuid4().hex[:4].upper()}"
    # 5. Dynamic shelf CRUD & shelf/store reports
    create_sh = client.post(
        "/api/shelves",
        headers=headers,
        json={
            "shelf_code": dyn_code,
            "name": "Seasonal Snacks",
            "category_name": "Snacks & Chips",
            "aisle_zone": "Endcap B",
            "floor_row": 3,
            "floor_col": 1,
            "product_ids": [a1_items[0]["product_id"]],
        },
    )
    assert create_sh.status_code == 201
    assert create_sh.json()["shelf_code"] == dyn_code

    store_csv = client.get("/api/reports/store/summary?format=csv")
    store_pdf = client.get("/api/reports/store/summary?format=pdf")
    shelf_csv = client.get("/api/reports/shelf/A3?format=csv")
    shelf_pdf = client.get("/api/reports/shelf/A3?format=pdf")
    assert store_csv.status_code == 200 and b"RetailVision AI" in store_csv.content
    assert store_pdf.status_code == 200 and store_pdf.content.startswith(b"%PDF")
    assert shelf_csv.status_code == 200 and b"A3" in shelf_csv.content
    assert shelf_pdf.status_code == 200 and shelf_pdf.content.startswith(b"%PDF")

    # Clean up test records
    client.delete(f"/api/shelves/{dyn_code}", headers=headers)
    client.delete(f"/api/inspections/{audit_data['id']}", headers=headers)
    for sid in scan_ids:
        client.delete(f"/api/inspections/{sid}", headers=headers)


def test_sample_gallery_nested_yolo_and_demo_reset(client: TestClient):
    headers = _admin_headers(client)

    # 1. Sample metadata filtering & nested media serving
    a3_samples_r = client.get("/api/samples?shelf_id=A3")
    assert a3_samples_r.status_code == 200
    payload = a3_samples_r.json()
    assert payload["generation_status_summary"]["generated_verified_count"] == 12
    assert any(s["name"] == "A3/low_stock.jpg" for s in payload["samples"])

    media_r = client.get("/api/media/samples/A3/healthy_stock.jpg")
    assert media_r.status_code == 200 and len(media_r.content) > 50_000

    # Nested traversal still blocked
    trav_r = client.get("/api/media/samples/A3/../../backend/.env.example")
    assert trav_r.status_code == 404

    # 2. Run YOLO inference on nested generated sample (A3/low_stock.jpg -> actual inference)
    scan_r = client.post(
        "/api/inspections/analyze",
        data={"shelf_code": "A3", "sample_name": "A3/low_stock.jpg", "source_type": "sample"},
    )
    assert scan_r.status_code == 201
    det = scan_r.json()
    assert det["shelf_code"] == "A3"
    assert det["total_detected_items"] >= 1

    # 3. Presentation demo reset endpoint preserves baseline, shelves & models while clearing session runs
    unauth_reset = client.post("/api/demo/reset")
    assert unauth_reset.status_code == 401

    reset_r = client.post("/api/demo/reset", headers=headers)
    assert reset_r.status_code == 200
    assert "reset" in reset_r.json()["message"].lower()

    dash = client.get("/api/dashboard/summary").json()
    assert dash["total_shelves"] >= 10
    assert any(i["inspection_code"] == "DEMO-SEED-001" for i in dash["recent_inspections"])


def test_sales_csv_import_and_invalid_rows(client: TestClient):
    headers = _admin_headers(client)
    csv_payload = (
        b"product_name,units_sold,hours_observed,date\n"
        b"Coke,16,8,2026-12-01\n"
        b"UnknownBrand,10,8,2026-12-01\n"
        b"Pepsi,-5,8,2026-12-01\n"
    )
    resp = client.post(
        "/api/sales/import",
        headers=headers,
        files={"file": ("sales.csv", csv_payload, "text/csv")},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["inserted"] == 1
    assert len(body["errors"]) == 2


def test_settings_persistence_and_recommendations_patch(client: TestClient):
    headers = _admin_headers(client)
    s_get = client.get("/api/settings")
    assert s_get.status_code == 200
    orig_conf = s_get.json()["confidence_threshold"]

    s_put = client.put("/api/settings", headers=headers, json={"confidence_threshold": 0.30})
    assert s_put.status_code == 200
    assert s_put.json()["confidence_threshold"] == 0.30

    # Restore original
    client.put("/api/settings", headers=headers, json={"confidence_threshold": orig_conf})

    recs = client.get("/api/recommendations").json()
    if recs:
        tid = recs[0]["id"]
        orig_status = recs[0]["status"]
        patched = client.patch(
            f"/api/recommendations/{tid}",
            headers=headers,
            json={"status": "in_progress"},
        )
        assert patched.status_code == 200
        assert patched.json()["status"] == "in_progress"
        client.patch(f"/api/recommendations/{tid}", headers=headers, json={"status": orig_status})

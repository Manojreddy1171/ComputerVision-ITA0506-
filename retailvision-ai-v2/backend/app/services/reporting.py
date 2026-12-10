import csv
import io
from datetime import UTC, datetime
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Image as RLImage
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.core.config import settings
from app.models.entities import ShelfInspection
from app.schemas.schemas import ShelfDetailOut, StoreDashboardSummaryOut


def _resolve_storage_or_sample_path(rel_path: str | None) -> Path | None:
    if not rel_path:
        return None
    if rel_path.startswith("samples/"):
        candidate = settings.samples_path / rel_path.replace("samples/", "", 1)
    else:
        candidate = settings.storage_path / rel_path
    return candidate if candidate.exists() else None


def _pdf_doc_and_styles(buffer: io.BytesIO):
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=16 * mm,
        rightMargin=16 * mm,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
    )
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "RVTitle",
        parent=styles["Heading1"],
        fontSize=15,
        textColor=colors.HexColor("#0F172A"),
        spaceAfter=4,
    )
    h2_style = ParagraphStyle(
        "RVH2",
        parent=styles["Heading2"],
        fontSize=11,
        textColor=colors.HexColor("#1E293B"),
        spaceBefore=10,
        spaceAfter=4,
    )
    body_style = ParagraphStyle(
        "RVBody",
        parent=styles["Normal"],
        fontSize=8.5,
        textColor=colors.HexColor("#334155"),
        leading=12,
    )
    return doc, title_style, h2_style, body_style


def _styled_table(rows: list[list[str]], col_widths: list[float], font_size: float = 8.0, header_hex: str = "#1E293B") -> Table:
    table = Table(rows, colWidths=col_widths)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor(header_hex)),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), font_size),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
                ("PADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    return table


def generate_inspection_csv(inspection: ShelfInspection, currency_symbol: str = "₹") -> bytes:
    """Generate structured CSV report for a shelf inspection."""
    output = io.StringIO()
    writer = csv.writer(output)

    writer.writerow(["RetailVision AI — Shelf Inspection Report"])
    writer.writerow(["Shelf", f"{inspection.shelf_code} — {inspection.shelf_name}"])
    writer.writerow(["Inspection Code", inspection.inspection_code])
    writer.writerow(["Inspection Type", inspection.inspection_type])
    writer.writerow(["Timestamp (UTC)", inspection.created_at.isoformat()])
    writer.writerow(["Source Type", inspection.source_type])
    writer.writerow(["Original File", inspection.original_filename])
    writer.writerow(["Model Mode", inspection.model_mode])
    writer.writerow(["Model Name", inspection.model_name])
    writer.writerow(["Image Quality", f"{inspection.image_quality_status} (Brightness={inspection.brightness_score}, Sharpness={inspection.sharpness_score})"])
    writer.writerow(["Total Visible Shelf Items", inspection.total_detected_items])
    writer.writerow(["Overall Availability (%)", f"{inspection.overall_availability_pct}%"])
    writer.writerow(["Total Estimated Revenue at Risk", f"{currency_symbol}{inspection.total_revenue_at_risk:.2f}"])
    writer.writerow(["Total Estimated Profit at Risk", f"{currency_symbol}{inspection.total_profit_at_risk:.2f}"])
    writer.writerow(["Highest Risk Product", inspection.highest_risk_product or "None"])
    writer.writerow(["Scope Note", "Detected counts represent visible shelf stock only, not warehouse inventory. Revenue figures are demand-based estimates."])
    writer.writerow([])

    writer.writerow(["Stock Availability Analysis"])
    writer.writerow(["Product", "Detected Qty", "Target Qty", "Min Threshold", "Shortage", "Availability %", "Avg Confidence", "Condition", "Restock Qty"])
    for sr in inspection.stock_results:
        conf_str = f"{sr.avg_confidence * 100:.1f}%" if sr.avg_confidence is not None else "N/A"
        writer.writerow([
            sr.product_name,
            sr.detected_quantity,
            sr.target_quantity,
            sr.min_threshold,
            sr.shortage_quantity,
            f"{sr.availability_pct:.1f}%",
            conf_str,
            sr.stock_condition,
            sr.recommended_restock_qty,
        ])
    writer.writerow([])

    writer.writerow(["Estimated Revenue Risk Breakdown"])
    writer.writerow(["Priority", "Product", "Detected Qty", f"Selling Price ({currency_symbol})", "Hourly Demand", "Demand Source", "Duration (hrs)", "Expected Demand", "Unmet Demand", f"Est. Revenue Loss ({currency_symbol})", f"Est. Profit Loss ({currency_symbol})", "Risk Level", "Reliable"])
    for re_item in sorted(inspection.revenue_estimates, key=lambda r: r.priority_rank):
        writer.writerow([
            re_item.priority_rank,
            re_item.product_name,
            re_item.detected_quantity,
            f"{re_item.selling_price_snapshot:.2f}",
            f"{re_item.hourly_demand_snapshot:.2f}",
            re_item.demand_source,
            f"{re_item.restocking_duration_hours:.1f}",
            f"{re_item.expected_demand:.2f}",
            f"{re_item.unmet_demand:.2f}",
            f"{re_item.potential_revenue_loss:.2f}",
            f"{re_item.potential_profit_loss:.2f}" if re_item.potential_profit_loss is not None else "N/A",
            re_item.risk_level.upper(),
            "Yes" if re_item.is_reliable_estimate else "No (Verification Required)",
        ])
    writer.writerow([])

    writer.writerow(["Restocking Recommendations"])
    writer.writerow(["Priority", "Product", "Recommended Qty", "Status", "Message"])
    for task in sorted(inspection.restocking_tasks, key=lambda t: t.priority_rank):
        writer.writerow([
            task.priority_rank,
            task.product_name,
            task.recommended_quantity,
            task.status,
            task.recommendation_message,
        ])

    return output.getvalue().encode("utf-8-sig")


def generate_inspection_pdf(inspection: ShelfInspection, currency_symbol: str = "₹") -> bytes:
    """Generate a professional PDF inspection report using ReportLab."""
    buffer = io.BytesIO()
    doc, title_style, h2_style, body_style = _pdf_doc_and_styles(buffer)

    elements = []
    elements.append(Paragraph(f"RetailVision AI — Shelf {inspection.shelf_code} ({inspection.shelf_name}) Inspection Report", title_style))
    elements.append(
        Paragraph(
            f"Inspection ID: <b>{inspection.inspection_code}</b> &nbsp;|&nbsp; "
            f"Type: <b>{inspection.inspection_type}</b> &nbsp;|&nbsp; "
            f"Date (UTC): {inspection.created_at.strftime('%Y-%m-%d %H:%M')} &nbsp;|&nbsp; "
            f"Mode: <b>{inspection.model_mode.upper()}</b>",
            body_style,
        )
    )
    elements.append(Spacer(1, 6))

    summary_data = [
        ["Visible Items Detected", "Shelf Availability", "Est. Revenue at Risk", "Highest Risk Product", "Image Quality"],
        [
            str(inspection.total_detected_items),
            f"{inspection.overall_availability_pct:.1f}% ({inspection.shelf_health_status})",
            f"{currency_symbol}{inspection.total_revenue_at_risk:,.2f}",
            inspection.highest_risk_product or "None",
            inspection.image_quality_status.upper(),
        ],
    ]
    elements.append(_styled_table(summary_data, [34 * mm, 40 * mm, 36 * mm, 36 * mm, 32 * mm], font_size=8.0, header_hex="#0F172A"))
    elements.append(Spacer(1, 6))

    orig_p = _resolve_storage_or_sample_path(inspection.original_image_path)
    ann_p = _resolve_storage_or_sample_path(inspection.annotated_image_path)
    img_row = []
    if orig_p:
        img_row.append(RLImage(str(orig_p), width=84 * mm, height=58 * mm, kind="proportional"))
    if ann_p and ann_p != orig_p:
        img_row.append(RLImage(str(ann_p), width=84 * mm, height=58 * mm, kind="proportional"))
    if img_row:
        elements.append(Paragraph("Visual Verification", h2_style))
        elements.append(Table([img_row], colWidths=[88 * mm] * len(img_row)))
        elements.append(Spacer(1, 6))

    elements.append(Paragraph("Stock Availability Analysis", h2_style))
    stock_rows = [["Product", "Detected", "Target", "Shortage", "Availability", "Confidence", "Condition"]]
    for sr in inspection.stock_results:
        stock_rows.append([
            sr.product_name,
            str(sr.detected_quantity),
            str(sr.target_quantity),
            str(sr.shortage_quantity),
            f"{sr.availability_pct:.0f}%",
            f"{sr.avg_confidence * 100:.1f}%" if sr.avg_confidence is not None else "—",
            sr.stock_condition,
        ])
    elements.append(_styled_table(stock_rows, [36 * mm, 18 * mm, 18 * mm, 18 * mm, 24 * mm, 24 * mm, 40 * mm]))

    elements.append(Paragraph("Estimated Revenue Loss & Demand Assumptions", h2_style))
    rev_rows = [["Rank", "Product", "Price", "Rate/hr", "Source", "Dur(h)", "Exp.Dem", "Unmet", "Est. Loss", "Risk"]]
    for re_item in sorted(inspection.revenue_estimates, key=lambda r: r.priority_rank):
        rev_rows.append([
            f"#{re_item.priority_rank}",
            re_item.product_name[:22],
            f"{currency_symbol}{re_item.selling_price_snapshot:.0f}",
            f"{re_item.hourly_demand_snapshot:.1f}",
            re_item.demand_source.replace("_", " "),
            f"{re_item.restocking_duration_hours:.0f}",
            f"{re_item.expected_demand:.1f}",
            f"{re_item.unmet_demand:.1f}",
            f"{currency_symbol}{re_item.potential_revenue_loss:.0f}",
            re_item.risk_level.upper(),
        ])
    elements.append(_styled_table(rev_rows, [12 * mm, 30 * mm, 15 * mm, 14 * mm, 24 * mm, 13 * mm, 16 * mm, 14 * mm, 22 * mm, 18 * mm], font_size=7.2))

    elements.append(Paragraph("Prioritized Restocking Recommendations", h2_style))
    for task in sorted(inspection.restocking_tasks, key=lambda t: t.priority_rank):
        elements.append(
            Paragraph(
                f"• <b>Priority #{task.priority_rank} ({task.product_name} — {task.status.upper()}):</b> {task.recommendation_message}",
                body_style,
            )
        )

    elements.append(Spacer(1, 8))
    elements.append(
        Paragraph(
            "<i>Disclaimer: Detected quantities reflect visible front-facing shelf stock only, not total warehouse inventory. "
            "Revenue figures represent estimated demand-driven risk rather than recorded accounting loss.</i>",
            body_style,
        )
    )

    doc.build(elements)
    return buffer.getvalue()


def generate_shelf_report_csv(shelf: ShelfDetailOut, currency_symbol: str = "₹") -> bytes:
    """Generate shelf-specific CSV report covering assigned catalogue and latest inspection if any."""
    if shelf.latest_inspection:
        # Build from structured shelf + latest inspection data
        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow([f"RetailVision AI — Shelf {shelf.shelf_code} ({shelf.name}) Status Report"])
        writer.writerow(["Category", shelf.category_name])
        writer.writerow(["Zone", shelf.aisle_zone])
        writer.writerow(["AI Model Supported", "Yes" if shelf.ai_supported else "No (Manual Audit Supported)"])
        writer.writerow(["Latest Inspection", shelf.last_inspection_code or "None"])
        writer.writerow(["Inspection Type", shelf.last_inspection_type or "None"])
        writer.writerow(["Health Status", shelf.health_status])
        writer.writerow(["Availability (%)", f"{shelf.availability_pct:.1f}%" if shelf.availability_pct is not None else "N/A"])
        writer.writerow(["Estimated Revenue at Risk", f"{currency_symbol}{shelf.estimated_revenue_loss:.2f}"])
        writer.writerow([])
        writer.writerow(["Product", "Detected Qty", "Target Qty", "Min Threshold", "Shortage", "Availability %", "Condition", "Restock Qty"])
        for sr in shelf.latest_inspection.stock_results:
            writer.writerow([
                sr.product_name,
                sr.detected_quantity,
                sr.target_quantity,
                sr.min_threshold,
                sr.shortage_quantity,
                f"{sr.availability_pct:.1f}%",
                sr.stock_condition,
                sr.recommended_restock_qty,
            ])
        writer.writerow([])
        writer.writerow(["Revenue Risk Estimates"])
        writer.writerow(["Priority", "Product", "Price", "Rate/hr", "Expected Demand", "Unmet Demand", f"Est. Loss ({currency_symbol})", "Risk"])
        for r in shelf.latest_inspection.revenue_estimates:
            writer.writerow([
                r.priority_rank,
                r.product_name,
                f"{r.selling_price_snapshot:.2f}",
                f"{r.hourly_demand_snapshot:.2f}",
                f"{r.expected_demand:.2f}",
                f"{r.unmet_demand:.2f}",
                f"{r.potential_revenue_loss:.2f}",
                r.risk_level.upper(),
            ])
        return output.getvalue().encode("utf-8-sig")

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([f"RetailVision AI — Shelf {shelf.shelf_code} ({shelf.name}) Baseline Report"])
    writer.writerow(["Category", shelf.category_name])
    writer.writerow(["Zone", shelf.aisle_zone])
    writer.writerow(["Status", "Not Inspected Yet"])
    writer.writerow(["AI Model Supported", "Yes" if shelf.ai_supported else "No (Manual Stock Audit Ready)"])
    writer.writerow([])
    writer.writerow(["Assigned Product Catalogue"])
    writer.writerow(["SKU", "Product", "Selling Price", "Target Qty", "Min Threshold", "Default Hourly Demand"])
    for ap in shelf.assigned_products:
        writer.writerow([
            ap.sku,
            ap.product_name,
            f"{currency_symbol}{ap.selling_price:.2f}",
            ap.target_quantity,
            ap.min_threshold,
            ap.hourly_demand,
        ])
    return output.getvalue().encode("utf-8-sig")


def generate_shelf_report_pdf(shelf: ShelfDetailOut, latest_insp_orm: ShelfInspection | None, currency_symbol: str = "₹") -> bytes:
    """Generate shelf-specific PDF report."""
    if latest_insp_orm is not None:
        return generate_inspection_pdf(latest_insp_orm, currency_symbol=currency_symbol)

    buffer = io.BytesIO()
    doc, title_style, h2_style, body_style = _pdf_doc_and_styles(buffer)
    elements = [
        Paragraph(f"RetailVision AI — Shelf {shelf.shelf_code}: {shelf.name}", title_style),
        Paragraph(
            f"Category: <b>{shelf.category_name}</b> &nbsp;|&nbsp; Zone: {shelf.aisle_zone} &nbsp;|&nbsp; "
            f"Status: <b>{shelf.health_status}</b> &nbsp;|&nbsp; Generated: {datetime.now(UTC).strftime('%Y-%m-%d %H:%M UTC')}",
            body_style,
        ),
        Spacer(1, 8),
        Paragraph("Assigned Product Catalogue (Awaiting Initial Inspection or Manual Audit)", h2_style),
    ]
    rows = [["SKU", "Product", "Price", "Target", "Min Threshold", "Est. Demand/hr"]]
    for ap in shelf.assigned_products:
        rows.append([
            ap.sku,
            ap.product_name,
            f"{currency_symbol}{ap.selling_price:.0f}",
            str(ap.target_quantity),
            str(ap.min_threshold),
            f"{ap.hourly_demand:.1f}",
        ])
    elements.append(_styled_table(rows, [28 * mm, 64 * mm, 20 * mm, 18 * mm, 24 * mm, 24 * mm]))
    doc.build(elements)
    return buffer.getvalue()


def generate_store_summary_csv(dashboard: StoreDashboardSummaryOut, currency_symbol: str = "₹") -> bytes:
    """Generate store-wide supermarket shelf summary CSV report."""
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["RetailVision AI — Store-Wide Supermarket Shelf Executive Report"])
    writer.writerow(["Store", f"{dashboard.store_name} ({dashboard.store_location})"])
    writer.writerow(["Generated (UTC)", datetime.now(UTC).isoformat()])
    writer.writerow(["Total Active Shelves", dashboard.total_shelves])
    writer.writerow(["Inspected Shelves", dashboard.inspected_shelves])
    writer.writerow(["Healthy / Low / Critical / Uninspected", f"{dashboard.healthy_shelves} / {dashboard.low_stock_shelves} / {dashboard.critical_shelves} / {dashboard.uninspected_shelves}"])
    writer.writerow(["Store-Wide Availability (%)", f"{dashboard.store_availability_pct:.1f}%"])
    writer.writerow(["Total Estimated Revenue at Risk (Latest per Shelf)", f"{currency_symbol}{dashboard.total_estimated_revenue_at_risk:.2f}"])
    writer.writerow(["Highest Risk Shelf", dashboard.highest_risk_shelf or "None"])
    writer.writerow(["Highest Risk Product", dashboard.highest_risk_product or "None"])
    writer.writerow([])
    writer.writerow(["Shelf ID", "Shelf Name", "Category", "Zone", "Model Support", "Availability %", "Condition", "Target Stock", "Detected Stock", f"Est. Revenue at Risk ({currency_symbol})", "Last Inspected"])
    for s in dashboard.shelves:
        writer.writerow([
            s.shelf_code,
            s.name,
            s.category_name,
            s.aisle_zone,
            "AI Supported" if s.ai_supported else "Manual Audit Only",
            f"{s.availability_pct:.1f}%" if s.availability_pct is not None else "Not Inspected",
            s.health_status,
            s.target_stock_total,
            s.detected_stock_total,
            f"{s.estimated_revenue_loss:.2f}",
            s.last_inspected_at.isoformat() if s.last_inspected_at else "Never",
        ])
    return output.getvalue().encode("utf-8-sig")


def generate_store_summary_pdf(dashboard: StoreDashboardSummaryOut, currency_symbol: str = "₹") -> bytes:
    """Generate store-wide executive supermarket PDF report."""
    buffer = io.BytesIO()
    doc, title_style, h2_style, body_style = _pdf_doc_and_styles(buffer)

    elements = [
        Paragraph("RetailVision AI — Store-Wide Supermarket Intelligence Report", title_style),
        Paragraph(
            f"Store: <b>{dashboard.store_name}</b> &nbsp;|&nbsp; Generated: {datetime.now(UTC).strftime('%Y-%m-%d %H:%M UTC')}",
            body_style,
        ),
        Spacer(1, 6),
    ]
    kpi_rows = [
        ["Total Shelves", "Inspected", "Critical / Low", "Store Availability", "Total Revenue at Risk", "Top Risk Shelf"],
        [
            str(dashboard.total_shelves),
            f"{dashboard.inspected_shelves}/{dashboard.total_shelves}",
            f"{dashboard.critical_shelves} Crit / {dashboard.low_stock_shelves} Low",
            f"{dashboard.store_availability_pct:.1f}%",
            f"{currency_symbol}{dashboard.total_estimated_revenue_at_risk:,.2f}",
            dashboard.highest_risk_shelf or "None",
        ],
    ]
    elements.append(_styled_table(kpi_rows, [24 * mm, 24 * mm, 30 * mm, 30 * mm, 38 * mm, 32 * mm], font_size=8.0, header_hex="#0F172A"))
    elements.append(Paragraph("Shelf-by-Shelf Inventory & Risk Overview (Latest Snapshot per Shelf)", h2_style))

    shelf_rows = [["ID", "Shelf Name", "Category", "Mode", "Avail %", "Condition", "Est. Risk", "Top Risk Item"]]
    for s in dashboard.shelves:
        shelf_rows.append([
            s.shelf_code,
            s.name[:22],
            s.category_name[:18],
            "AI" if s.ai_supported else "Manual",
            f"{s.availability_pct:.0f}%" if s.availability_pct is not None else "—",
            s.health_status,
            f"{currency_symbol}{s.estimated_revenue_loss:,.0f}",
            (s.highest_risk_product or "—")[:18],
        ])
    elements.append(_styled_table(shelf_rows, [12 * mm, 32 * mm, 28 * mm, 16 * mm, 16 * mm, 26 * mm, 22 * mm, 26 * mm], font_size=7.5))
    elements.append(Spacer(1, 8))
    elements.append(
        Paragraph(
            "<i>Note: Store-wide revenue risk aggregates only the latest inspection per active shelf to avoid duplicate counting across historical scans. "
            "Shelves without custom YOLO weights use Manual Stock Audits or remain marked Not Inspected.</i>",
            body_style,
        )
    )
    doc.build(elements)
    return buffer.getvalue()

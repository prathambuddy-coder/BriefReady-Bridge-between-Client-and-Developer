"""Branded PDF and DOCX document generator for verified BriefReady exports."""

from datetime import datetime, timezone
from io import BytesIO
from xml.sax.saxutils import escape

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Inches, Pt, RGBColor
from reportlab.lib import colors
from reportlab.lib.pagesizes import LETTER
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from ..schemas import ExportBriefRequest


def _generated_date_label() -> str:
    return datetime.now(timezone.utc).strftime("%B %d, %Y (%H:%M UTC)")


def _clean(value: str, fallback: str = "To Be Confirmed") -> str:
    v = (value or "").strip()
    return v if v else fallback


def _pdf_safe(text: str) -> str:
    return escape(text or "").replace("\n", "<br/>")


def export_brief_docx(payload: ExportBriefRequest) -> bytes:
    """Render a branded Microsoft Word (.docx) specification from live brief data."""
    doc = Document()

    for section in doc.sections:
        section.top_margin = Inches(0.8)
        section.bottom_margin = Inches(0.8)
        section.left_margin = Inches(0.85)
        section.right_margin = Inches(0.85)

    ws = payload.workspace_state
    title = _clean(payload.project_title or ws.project_title, "Project Brief")
    generated_at = _generated_date_label()

    # Brand header
    brand_p = doc.add_paragraph()
    brand_run = brand_p.add_run("BRIEFREADY  ·  REQUIREMENT AUDITOR")
    brand_run.bold = True
    brand_run.font.size = Pt(9)
    brand_run.font.color.rgb = RGBColor(109, 40, 217)

    h1 = doc.add_heading(title, level=0)
    if h1.runs:
        h1.runs[0].font.color.rgb = RGBColor(15, 23, 42)

    meta_p = doc.add_paragraph()
    meta_run = meta_p.add_run(
        f"Generated: {generated_at}   |   Scope Readiness: "
        f"{payload.settled_dimensions} / {payload.total_dimensions} dimensions settled "
        f"({payload.completeness_percentage}%)"
    )
    meta_run.font.size = Pt(9.5)
    meta_run.font.color.rgb = RGBColor(100, 116, 139)

    # 1. Project Overview & Key Summary Table
    doc.add_heading("1. Project Brief Overview", level=1)
    if ws.project_overview.strip():
        doc.add_paragraph(ws.project_overview.strip())
    if ws.project_objectives.strip():
        obj_p = doc.add_paragraph()
        r_lbl = obj_p.add_run("Project Objectives: ")
        r_lbl.bold = True
        obj_p.add_run(ws.project_objectives.strip())

    summary_rows = [
        ("Target Timeline", _clean(ws.target_timeline)),
        ("Budget & Constraints", _clean(ws.budget_and_constraints)),
        ("Content & Asset Ownership", _clean(ws.content_ownership)),
        ("Definition of Done", _clean(ws.definition_of_done)),
        ("Project Scope", _clean(ws.project_scope)),
        ("Technical Considerations", _clean(ws.technical_considerations)),
    ]
    summary_table = doc.add_table(rows=1, cols=2)
    summary_table.style = "Table Grid"
    hdr_cells = summary_table.rows[0].cells
    hdr_cells[0].text = "Dimension"
    hdr_cells[1].text = "Verified Details / Status"
    for c in hdr_cells:
        for p in c.paragraphs:
            for r in p.runs:
                r.bold = True
    for label, val in summary_rows:
        row_cells = summary_table.add_row().cells
        row_cells[0].text = label
        row_cells[1].text = val

    def _add_bullet_section(heading: str, items: list[str], empty_msg: str) -> None:
        doc.add_heading(heading, level=1)
        cleaned = [item.strip() for item in items if item.strip()]
        if not cleaned:
            p = doc.add_paragraph(empty_msg)
            if p.runs:
                p.runs[0].italic = True
            return
        for item in cleaned:
            doc.add_paragraph(item, style="List Bullet")

    _add_bullet_section(
        "2. Functional Requirements",
        ws.functional_requirements,
        "No explicit functional requirements listed yet.",
    )
    _add_bullet_section(
        "3. Non-Functional Requirements",
        ws.non_functional_requirements,
        "To Be Confirmed (none specified in source request).",
    )
    _add_bullet_section(
        "4. Out-of-Scope Items",
        ws.out_of_scope_items,
        "None explicitly excluded.",
    )
    _add_bullet_section(
        "5. Assumptions & Guardrail Notes",
        [*ws.assumptions, *payload.warnings],
        "No unverified assumptions accepted as confirmed.",
    )
    _add_bullet_section(
        "6. Items To Be Confirmed",
        ws.to_be_confirmed_items,
        "No unresolved gaps remaining.",
    )

    # Evidence Audit Table
    if payload.confirmed_items or payload.unclear_items or payload.missing_items:
        doc.add_heading("7. Source Quote Audit", level=1)
        audit_table = doc.add_table(rows=1, cols=4)
        audit_table.style = "Table Grid"
        ah = audit_table.rows[0].cells
        ah[0].text = "Classification"
        ah[1].text = "Category"
        ah[2].text = "Finding"
        ah[3].text = "Source Quote / Note"
        for c in ah:
            for p in c.paragraphs:
                for r in p.runs:
                    r.bold = True
        for item in payload.confirmed_items:
            rc = audit_table.add_row().cells
            rc[0].text = "Confirmed"
            rc[1].text = item.category
            rc[2].text = item.statement
            rc[3].text = f'"{item.exact_quote}"'
        for item in payload.unclear_items:
            rc = audit_table.add_row().cells
            rc[0].text = "Ambiguous"
            rc[1].text = item.category
            rc[2].text = item.ambiguity_reason
            rc[3].text = f'"{item.vague_phrase}"'
        for item in payload.missing_items:
            rc = audit_table.add_row().cells
            rc[0].text = f"Missing ({item.priority})"
            rc[1].text = item.category
            rc[2].text = item.missing_decision
            rc[3].text = "Not specified in client request"

    # Deliverables Checklist Table
    doc.add_heading("8. Deliverables Checklist", level=1)
    if ws.checklist:
        deliv_table = doc.add_table(rows=1, cols=3)
        deliv_table.style = "Table Grid"
        dh = deliv_table.rows[0].cells
        dh[0].text = "Done"
        dh[1].text = "Deliverable"
        dh[2].text = "Verification Status"
        for c in dh:
            for p in c.paragraphs:
                for r in p.runs:
                    r.bold = True
        for d in ws.checklist:
            rc = deliv_table.add_row().cells
            rc[0].text = "Completed" if d.checked else "Pending"
            rc[1].text = d.title or "Untitled deliverable"
            rc[2].text = d.status
    else:
        doc.add_paragraph("No deliverables listed.")

    # Client Questions Table
    doc.add_heading("9. Client Follow-Up Questions", level=1)
    if ws.questions:
        q_table = doc.add_table(rows=1, cols=4)
        q_table.style = "Table Grid"
        qh = q_table.rows[0].cells
        qh[0].text = "Priority"
        qh[1].text = "Question"
        qh[2].text = "Reason"
        qh[3].text = "Status"
        for c in qh:
            for p in c.paragraphs:
                for r in p.runs:
                    r.bold = True
        for q in ws.questions:
            rc = q_table.add_row().cells
            rc[0].text = q.priority
            rc[1].text = q.question
            rc[2].text = q.reason
            rc[3].text = "Resolved" if q.resolved else "Open"
    else:
        doc.add_paragraph("No client follow-up questions remaining.")

    footer_p = doc.add_paragraph()
    footer_p.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    fr = footer_p.add_run("Generated by BriefReady — Evidence-backed Requirement Auditing")
    fr.font.size = Pt(8.5)
    fr.font.color.rgb = RGBColor(148, 163, 184)

    buf = BytesIO()
    doc.save(buf)
    return buf.getvalue()


def export_brief_pdf(payload: ExportBriefRequest) -> bytes:
    """Render a branded vector PDF report containing live verified brief data."""
    buf = BytesIO()
    pdf = SimpleDocTemplate(
        buf,
        pagesize=LETTER,
        leftMargin=0.7 * inch,
        rightMargin=0.7 * inch,
        topMargin=0.7 * inch,
        bottomMargin=0.7 * inch,
        title=payload.project_title,
        author="BriefReady",
    )

    styles = getSampleStyleSheet()
    brand_style = ParagraphStyle(
        "BriefReadyBrand",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=9,
        textColor=colors.HexColor("#7C3AED"),
        spaceAfter=4,
    )
    title_style = ParagraphStyle(
        "BriefReadyTitle",
        parent=styles["Heading1"],
        fontName="Helvetica-Bold",
        fontSize=19,
        leading=23,
        textColor=colors.HexColor("#0F172A"),
        spaceAfter=4,
    )
    meta_style = ParagraphStyle(
        "BriefReadyMeta",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=9,
        textColor=colors.HexColor("#64748B"),
        spaceAfter=14,
    )
    h2_style = ParagraphStyle(
        "BriefReadyH2",
        parent=styles["Heading2"],
        fontName="Helvetica-Bold",
        fontSize=12.5,
        leading=16,
        textColor=colors.HexColor("#1E1B4B"),
        spaceBefore=12,
        spaceAfter=6,
    )
    body_style = ParagraphStyle(
        "BriefReadyBody",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=9.5,
        leading=13.5,
        textColor=colors.HexColor("#1E293B"),
        spaceAfter=4,
    )
    cell_style = ParagraphStyle(
        "BriefReadyCell",
        parent=styles["Normal"],
        fontName="Helvetica",
        fontSize=8.5,
        leading=11.5,
        textColor=colors.HexColor("#1E293B"),
    )
    cell_hdr_style = ParagraphStyle(
        "BriefReadyCellHdr",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=8.5,
        leading=11,
        textColor=colors.white,
    )

    ws = payload.workspace_state
    title = _clean(payload.project_title or ws.project_title, "Project Brief")
    generated_at = _generated_date_label()

    story = [
        Paragraph("BRIEFREADY  ·  REQUIREMENT AUDITOR", brand_style),
        Paragraph(_pdf_safe(title), title_style),
        Paragraph(
            _pdf_safe(
                f"Generated: {generated_at}   |   Coverage: "
                f"{payload.settled_dimensions} / {payload.total_dimensions} settled "
                f"({payload.completeness_percentage}%)"
            ),
            meta_style,
        ),
        Paragraph("1. Project Brief Overview", h2_style),
    ]

    if ws.project_overview.strip():
        story.append(Paragraph(_pdf_safe(ws.project_overview.strip()), body_style))
    if ws.project_objectives.strip():
        story.append(
            Paragraph(
                f"<b>Objectives:</b> {_pdf_safe(ws.project_objectives.strip())}",
                body_style,
            )
        )

    overview_data = [
        [Paragraph("Field", cell_hdr_style), Paragraph("Status / Value", cell_hdr_style)],
        [Paragraph("Target Timeline", cell_style), Paragraph(_pdf_safe(_clean(ws.target_timeline)), cell_style)],
        [Paragraph("Budget & Constraints", cell_style), Paragraph(_pdf_safe(_clean(ws.budget_and_constraints)), cell_style)],
        [Paragraph("Content Ownership", cell_style), Paragraph(_pdf_safe(_clean(ws.content_ownership)), cell_style)],
        [Paragraph("Definition of Done", cell_style), Paragraph(_pdf_safe(_clean(ws.definition_of_done)), cell_style)],
        [Paragraph("Project Scope", cell_style), Paragraph(_pdf_safe(_clean(ws.project_scope)), cell_style)],
        [Paragraph("Technical Notes", cell_style), Paragraph(_pdf_safe(_clean(ws.technical_considerations)), cell_style)],
    ]
    tbl_style = TableStyle(
        [
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E1B4B")),
            ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("TOPPADDING", (0, 0), (-1, -1), 5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ("LEFTPADDING", (0, 0), (-1, -1), 6),
            ("RIGHTPADDING", (0, 0), (-1, -1), 6),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
        ]
    )
    overview_tbl = Table(overview_data, colWidths=[1.8 * inch, 5.2 * inch], repeatRows=1)
    overview_tbl.setStyle(tbl_style)
    story.append(Spacer(1, 4))
    story.append(overview_tbl)

    def _add_pdf_bullets(sec_title: str, items: list[str], empty_text: str) -> None:
        story.append(Paragraph(sec_title, h2_style))
        cleaned = [item.strip() for item in items if item.strip()]
        if not cleaned:
            story.append(Paragraph(f"<i>{_pdf_safe(empty_text)}</i>", body_style))
            return
        for item in cleaned:
            story.append(Paragraph(f"•  {_pdf_safe(item)}", body_style))

    _add_pdf_bullets(
        "2. Functional Requirements",
        ws.functional_requirements,
        "No explicit functional requirements listed yet.",
    )
    _add_pdf_bullets(
        "3. Non-Functional Requirements",
        ws.non_functional_requirements,
        "To Be Confirmed (none specified in source request).",
    )
    _add_pdf_bullets(
        "4. Out-of-Scope Items",
        ws.out_of_scope_items,
        "None explicitly excluded.",
    )
    _add_pdf_bullets(
        "5. Assumptions & Guardrail Notes",
        [*ws.assumptions, *payload.warnings],
        "No unverified assumptions accepted as confirmed.",
    )
    _add_pdf_bullets(
        "6. Items To Be Confirmed",
        ws.to_be_confirmed_items,
        "No unresolved gaps remaining.",
    )

    # Audit table
    if payload.confirmed_items or payload.unclear_items or payload.missing_items:
        story.append(Paragraph("7. Source Quote Audit", h2_style))
        audit_rows = [
            [
                Paragraph("Status", cell_hdr_style),
                Paragraph("Category", cell_hdr_style),
                Paragraph("Finding", cell_hdr_style),
                Paragraph("Evidence / Quote", cell_hdr_style),
            ]
        ]
        for item in payload.confirmed_items:
            audit_rows.append(
                [
                    Paragraph("Confirmed", cell_style),
                    Paragraph(_pdf_safe(item.category), cell_style),
                    Paragraph(_pdf_safe(item.statement), cell_style),
                    Paragraph(_pdf_safe(f'"{item.exact_quote}"'), cell_style),
                ]
            )
        for item in payload.unclear_items:
            audit_rows.append(
                [
                    Paragraph("Ambiguous", cell_style),
                    Paragraph(_pdf_safe(item.category), cell_style),
                    Paragraph(_pdf_safe(item.ambiguity_reason), cell_style),
                    Paragraph(_pdf_safe(f'"{item.vague_phrase}"'), cell_style),
                ]
            )
        for item in payload.missing_items:
            audit_rows.append(
                [
                    Paragraph(_pdf_safe(f"Missing ({item.priority})"), cell_style),
                    Paragraph(_pdf_safe(item.category), cell_style),
                    Paragraph(_pdf_safe(item.missing_decision), cell_style),
                    Paragraph("Not specified", cell_style),
                ]
            )
        audit_tbl = Table(
            audit_rows,
            colWidths=[1.05 * inch, 1.35 * inch, 2.3 * inch, 2.3 * inch],
            repeatRows=1,
        )
        audit_tbl.setStyle(tbl_style)
        story.append(audit_tbl)

    # Deliverables table
    story.append(Paragraph("8. Deliverables Checklist", h2_style))
    if ws.checklist:
        deliv_rows = [
            [
                Paragraph("State", cell_hdr_style),
                Paragraph("Deliverable", cell_hdr_style),
                Paragraph("Verification", cell_hdr_style),
            ]
        ]
        for d in ws.checklist:
            deliv_rows.append(
                [
                    Paragraph("Done" if d.checked else "Pending", cell_style),
                    Paragraph(_pdf_safe(d.title or "Untitled deliverable"), cell_style),
                    Paragraph(_pdf_safe(d.status), cell_style),
                ]
            )
        deliv_tbl = Table(deliv_rows, colWidths=[0.9 * inch, 4.5 * inch, 1.6 * inch], repeatRows=1)
        deliv_tbl.setStyle(tbl_style)
        story.append(deliv_tbl)
    else:
        story.append(Paragraph("<i>No deliverables listed.</i>", body_style))

    # Questions table
    story.append(Paragraph("9. Client Follow-Up Questions", h2_style))
    if ws.questions:
        q_rows = [
            [
                Paragraph("Priority", cell_hdr_style),
                Paragraph("Question", cell_hdr_style),
                Paragraph("Reason", cell_hdr_style),
                Paragraph("Status", cell_hdr_style),
            ]
        ]
        for q in ws.questions:
            q_rows.append(
                [
                    Paragraph(_pdf_safe(q.priority), cell_style),
                    Paragraph(_pdf_safe(q.question), cell_style),
                    Paragraph(_pdf_safe(q.reason), cell_style),
                    Paragraph("Resolved" if q.resolved else "Open", cell_style),
                ]
            )
        q_tbl = Table(
            q_rows,
            colWidths=[0.85 * inch, 2.9 * inch, 2.45 * inch, 0.8 * inch],
            repeatRows=1,
        )
        q_tbl.setStyle(tbl_style)
        story.append(q_tbl)
    else:
        story.append(Paragraph("<i>No client follow-up questions remaining.</i>", body_style))

    pdf.build(story)
    return buf.getvalue()

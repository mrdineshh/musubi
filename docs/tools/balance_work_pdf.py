"""Builds docs/Musubi Balance Work.pdf, the shareable summary of section 1 of docs/TODO.md.

Run from the repository root:  python docs/tools/balance_work_pdf.py "docs/Musubi Balance Work.pdf"
Needs reportlab (pip install reportlab). Update the text below whenever section 1 of the to-do changes.
"""
import sys
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.colors import HexColor, white
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import (SimpleDocTemplate, Paragraph, Spacer, ListFlowable, ListItem, KeepTogether, Table,
                                TableStyle, Flowable)

OUT = sys.argv[1]
NAVY = HexColor("#08182A"); INK = HexColor("#0B1B2B"); SUB = HexColor("#44606F")
GREEN = HexColor("#0B785B"); BLUE = HexColor("#2F6BFF"); MINT = HexColor("#3DDC84")
TINT = HexColor("#EEF6F9"); LINE = HexColor("#DCEAF0"); SOFT = HexColor("#DDF8EE")
W, H = A4
M = 20 * mm
CW = W - 2 * M - 12  # the frame keeps 6 pt padding on each side


class AccentRule(Flowable):
    """A short two-colour rule (Musubi blue to green)."""
    def __init__(self, width=38 * mm, height=1.6 * mm):
        super().__init__(); self.width, self.height = width, height
    def draw(self):
        n = 60
        for i in range(n):
            t = i / (n - 1)
            self.canv.setFillColorRGB(BLUE.red + (MINT.red - BLUE.red) * t, BLUE.green + (MINT.green - BLUE.green) * t,
                                      BLUE.blue + (MINT.blue - BLUE.blue) * t)
            self.canv.rect(self.width * i / n, 0, self.width / n + 0.4, self.height, stroke=0, fill=1)


title = ParagraphStyle("t", fontName="Helvetica-Bold", fontSize=20, leading=24, textColor=NAVY)
meta = ParagraphStyle("m", fontName="Helvetica", fontSize=9.5, leading=13, textColor=SUB)
intro = ParagraphStyle("i", fontName="Helvetica", fontSize=10.2, leading=14.5, textColor=INK)
h = ParagraphStyle("h", fontName="Helvetica-Bold", fontSize=13, leading=16, textColor=NAVY)
num = ParagraphStyle("n", fontName="Helvetica-Bold", fontSize=10.5, leading=12, textColor=white, alignment=1)
lbl = ParagraphStyle("l", fontName="Helvetica-Bold", fontSize=8.2, leading=10, textColor=GREEN)
body = ParagraphStyle("b", fontName="Helvetica", fontSize=9.8, leading=13.8, textColor=INK)


def heading(n, name):
    badge = Table([[Paragraph(str(n), num)]], colWidths=[7.5 * mm], rowHeights=[7.5 * mm])
    badge.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), GREEN), ("ROUNDEDCORNERS", [3.5, 3.5, 3.5, 3.5]),
                               ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("LEFTPADDING", (0, 0), (-1, -1), 0),
                               ("RIGHTPADDING", (0, 0), (-1, -1), 0), ("TOPPADDING", (0, 0), (-1, -1), 0),
                               ("BOTTOMPADDING", (0, 0), (-1, -1), 0)]))
    t = Table([[badge, Paragraph(name, h)]], colWidths=[10.5 * mm, CW - 10.5 * mm])
    t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("LEFTPADDING", (0, 0), (-1, -1), 0),
                           ("RIGHTPADDING", (0, 0), (-1, -1), 0), ("TOPPADDING", (0, 0), (-1, -1), 0),
                           ("BOTTOMPADDING", (0, 0), (-1, -1), 0), ("LINEBELOW", (0, 0), (-1, -1), 0.8, LINE),
                           ("BOTTOMPADDING", (0, 0), (-1, -1), 2.5 * mm)]))
    return t


def status_box(text):
    t = Table([[Paragraph("WHERE IT STANDS", lbl)], [Paragraph(text, body)]], colWidths=[CW - 10.5 * mm])
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), TINT), ("LINEBEFORE", (0, 0), (0, -1), 2.2, MINT),
                           ("LEFTPADDING", (0, 0), (-1, -1), 4 * mm), ("RIGHTPADDING", (0, 0), (-1, -1), 4 * mm),
                           ("TOPPADDING", (0, 0), (0, 0), 2.6 * mm), ("BOTTOMPADDING", (0, 0), (0, 0), 0.8 * mm),
                           ("TOPPADDING", (0, 1), (0, 1), 0), ("BOTTOMPADDING", (0, 1), (0, 1), 2.8 * mm)]))
    return t


def steps(items):
    return ListFlowable([ListItem(Paragraph(t, body), leftIndent=15, value=i + 1) for i, t in enumerate(items)],
                        bulletType="1", bulletFormat="%s.", bulletFontName="Helvetica-Bold", bulletFontSize=9.5,
                        bulletColor=GREEN, leftIndent=15)


def indent(flowables):
    t = Table([[f] for f in flowables], colWidths=[CW - 10.5 * mm])
    t.setStyle(TableStyle([("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                           ("TOPPADDING", (0, 0), (-1, -1), 0), ("BOTTOMPADDING", (0, 0), (-1, -1), 0)]))
    wrap = Table([["", t]], colWidths=[10.5 * mm, CW - 10.5 * mm])
    wrap.setStyle(TableStyle([("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                              ("TOPPADDING", (0, 0), (-1, -1), 0), ("BOTTOMPADDING", (0, 0), (-1, -1), 0)]))
    return wrap


def item(n, name, now, todo):
    return KeepTogether([
        heading(n, name), Spacer(1, 3.5 * mm),
        indent([status_box(now), Spacer(1, 3.5 * mm), Paragraph("TO DO", lbl), Spacer(1, 1.5 * mm), steps(todo)]),
        Spacer(1, 8 * mm)])


s = [Paragraph("Musubi: Balance Work", title), Spacer(1, 2.5 * mm), AccentRule(), Spacer(1, 3 * mm),
     Paragraph("8 December 2026", meta), Spacer(1, 5 * mm),
     Paragraph("Musubi is live at <b>musubi.econz.ai</b> and in use by test users. Four pieces of work remain before it "
               "is complete and ready for everyday use across Econz.", intro), Spacer(1, 8 * mm)]

s.append(item(1, "Publish the browser extension",
    "The extension works in Gmail and Google Calendar and has been tested. Admins already choose who can use it "
    "(Admin &gt; Extension access). The privacy page and the store texts are ready.",
    ["Register a Chrome Web Store developer account (one-time US$5) with a company Google account.",
     "Create a test account for Google's reviewers, with sample contacts (Musubi only allows Econz accounts).",
     "Record a short video (about 2 minutes), take 1 to 5 screenshots and set a support email.",
     "Upload the extension as a <b>Private</b> item (Econz only) and pass Google's review.",
     "Ask the Google Workspace admin to install it automatically for everyone in Econz. After that, updates "
     "reach everyone on their own."]))

s.append(item(2, "Own SMTP server for campaigns",
    "Campaigns work end to end: audiences, emails, journeys, approval, scheduling, unsubscribe links and open and "
    "click tracking. Only the campaign owner can change or send a campaign. Emails currently go out from each "
    "owner's Gmail (about 500 a day per person).",
    ["Build and run Econz's own SMTP (mail sending) server.",
     "Set up the sending domain so campaign emails reach the inbox and are not marked as spam.",
     "Send all campaign emails through this server instead of personal Gmail accounts.",
     "Detect bounced emails and keep those addresses out of future sends.",
     "Test with a small campaign before switching over."]))

s.append(item(3, "Contracts with real data, checked by RevOps",
    "Orders and NDAs work end to end (approval, customer signing, PDF and Word copies), but the product "
    "catalogue still has sample prices. A notice tells people creating orders that prices may be out of date.",
    ["Enter the real list price for every product plan and currency, then turn the price notice off.",
     "Add the Google Cloud products (for example Compute Engine), with any annexure text they need.",
     "Hand the order and NDA documents to the RevOps team to check the wording, the layout and the customer "
     "details (legal form, foreign customers, contract terms).",
     "Fix anything RevOps finds.",
     "Connect Musubi with <b>Proposal Builder</b>."]))

s.append(item(4, "Production rollout with the data import",
    "The system is live and stable but holds test data. Gmail and Calendar work through each person's own "
    "Connect Google in Profile.",
    ["Rehearse the whole rollout on a copy of the database first.",
     "Take a full backup of the live database.",
     "Make sure every user has clicked <b>Connect Google</b> in their Profile.",
     "Add a baseline database script, so a clean database can be built from scratch.",
     "Remove all test data.",
     "Import the real data from HubSpot (companies, contacts, deals and related records)."]))


def footer(c, doc):
    c.saveState()
    c.setStrokeColor(LINE); c.setLineWidth(0.6); c.line(M, 14 * mm, W - M, 14 * mm)
    c.setFont("Helvetica", 8); c.setFillColor(SUB)
    c.drawString(M, 9.5 * mm, "Musubi: Balance Work"); c.drawRightString(W - M, 9.5 * mm, "Page %d" % doc.page)
    c.restoreState()


SimpleDocTemplate(OUT, pagesize=A4, leftMargin=M, rightMargin=M, topMargin=20 * mm, bottomMargin=20 * mm,
                  title="Musubi Balance Work", author="Econz").build(s, onFirstPage=footer, onLaterPages=footer)
print("ok")

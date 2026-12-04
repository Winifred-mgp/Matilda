# Prompt: R&C siting checker for 8 Powell Street

I'm Lachlan Payne. My partner Alisha Fung and I are building at Lot 1 (#8) Powell Street, Reservoir VIC 3073 (Darebin Council). Builder is ABN Group (VIC) Pty Ltd t/a Boutique Homes, Airlie 30 with Highland Designer façade. Current contract is Job 503180 (HIA contract signed around 11 Nov 2026, replaces Job 501625).

I want a tool that lets me move the house on the lot and shows whether the Report & Consent (R&C) applications are still valid. Use plain Australian English and metric (mm / m) throughout.

## Background

Three R&Cs are lodged with Darebin and are in the neighbour advertising phase:

- **Reg 79**: side and rear setbacks
- **Reg 80**: wall on boundary (the garage wall next to No. 10)
- **Reg 81**: daylight to existing habitable room windows (No. 10)

Brandon Iurato (ABN) says **Reg 74** (front setback) is not required. The house is sited about 9.7 m from the front boundary against a 9 m benchmark.

Figures from my earlier audit of the 501625 drawings (Rev 02). These may be out of date, so re-extract everything from the 503180 plans and don't trust these:

- Reg 80: 6.47 m long, 25.08 m² on the boundary, average wall height 3.88 m
- Reg 79: wall height 5,350 mm from natural ground level, setback dimension 1,516 mm, required about 1,525 mm (that used the old inline formula, and Reg 79 has since been rewritten, so re-derive it)
- Reg 81: a window on No. 10 that the plans treat as habitable but I say is a bathroom (non-habitable)
- Brandon says a ~260 mm setback discrepancy is already fixed on the plans

## Sources (read these first)

- Gmail: search `"503180 - Contract Plans.pdf"` and download the attachment (a likely thread is 1a1a0ccbcbd7d1f8, which also has `503180 - ADDENDA.pdf`). Use the plans as the baseline.
- Google Drive: "501625_Payne_Plan_Audit.md" and "Powell Street KDRB Feedback & Action Register (26 Nov 2026)".
- **Regulations (authoritative source only):** Building Regulations 2018 (Vic) on Victorian Legislation. Version history: https://www.legislation.vic.gov.au/in-force/statutory-rules/building-regulations-2018. When I checked (4 Dec 2026), Version 032, in force from 27 Oct 2026, was current, with the full text at https://content.legislation.vic.gov.au/sites/default/files/2026-10/18-38sr032.docx (authorised PDF: .../2026-10/18-38sra032-authorised.pdf). Check the version history for anything newer. Pull the text of regs 74, 79, 80 and 81.
- **Regs 74 and 79 now defer to the Victoria Planning Provisions (VPP).** S.R. No. 173/2026 rewrote them. Reg 74(2) points to Table A2-1 in clause 54.02-1 (or a zone schedule under Reg 74(1)). Reg 79(2) points to Standard A2-3 in clause 54.02-3. Fetch those clauses from the official Victorian planning schemes site (the VPP, in-force version) and quote them. I couldn't reach the planning site from my environment, so if it's blocked, stop and tell me which host.
- **Which version applies to us:** my R&C was lodged around mid-Nov 2026. Find the commencement and any transitional provisions in S.R. No. 173/2026 itself (they may not appear in the consolidated text), compare Versions 031 and 032 for regs 74, 79, 80 and 81, and tell me which text applies to our application. I'll confirm with Brandon.
- **Guidance (secondary):** Victorian Building Authority, https://www.vba.vic.gov.au, on how report and consent works. It refused my automated request with a 403. Don't try to get around that. Skip it if it's blocked.
- Don't take rules from blogs, builder or consultant summaries, ResCode explainers, or your own memory.

If you can't reach Gmail or Drive, ask me to put the PDF in the repo and don't guess dimensions. If you can't reach the Victorian Legislation site, stop and tell me. Don't fall back to memory or a third-party summary.

## What the tool does

A single self-contained HTML file (vanilla JS + SVG, no build step, no CDN, no network calls, works offline).

1. **Site plan to scale** showing the lot boundary, house footprint, garage, No. 10's building outline and No. 10's windows.
2. **Move the house** by dragging it, arrow keys, and numeric X/Y offset inputs in mm. Show front, side and rear setbacks live. Include a reset to the plan position.
3. **Per-regulation checks**, each showing the rule, the formula, the inputs used and the result:
   - Reg 74: front setback against the benchmark. I don't know how the 9 m is derived. Work it out (zone schedule, or Table A2-1 in clause 54.02-1), show it, and let me override it. Show the encroachments Reg 74(3) allows (porch, eaves and so on).
   - Reg 79: side and rear setback against Standard A2-3 in clause 54.02-3. Show the standard's formula and the encroachments allowed under Reg 79(3) and (4).
   - Reg 80: length and average height of boundary wall.
   - Reg 81: light court and 55° arc test against No. 10's habitable windows. Let me toggle each of No. 10's windows between habitable and non-habitable, so I can see the result if the bathroom window is accepted as non-habitable.
4. **Status against what was lodged.** Treat the 503180 plan siting as the lodged baseline (confirm with me). For each reg, show one of:
   - Not required
   - Required, covered by the lodged R&C (variation no worse than lodged)
   - Required, variation now worse than lodged (R&C likely needs amending or re-advertising)
   - Newly triggered (no R&C lodged)
   - No longer required
5. **Summary panel** with the answer to "are the lodged R&Cs still valid at this position?", plus a copy-to-clipboard text summary I can send to Brandon.
6. **Inputs panel** where every dimension shows its source (sheet, page, or "assumed") and is editable. Flag anything unverified.

## Rules

- Take every threshold and formula from the regulation text you fetched from legislation.vic.gov.au, not from memory. Keep the extracted wording in a separate data file, quoted verbatim, with the URL, the version or "in force from" date shown on the site, and the date you fetched it.
- Show the regulation number and a short quote next to each check in the UI, plus the version date. Make thresholds editable, and flag any value I've overridden.
- If the site shows a newer or pending version of any of these regs, tell me before building.
- Watch for text-extraction errors when reading the regulation documents. For example, the decimal point in "3·2 m" can drop out and read as "32 m". Check every number against the source.
- Show a clear note that this is an indicative check only. Darebin decides the R&C, and the building surveyor and Brandon confirm. It is not legal or surveying advice.
- Don't invent dimensions. If a figure isn't on the plans, mark it as missing and ask me.
- Keep my personal details out of the file apart from the site address.

## Process

1. Read the sources, then list the dimensions you extracted, which side No. 10 is on, and anything unclear or inconsistent between the plans, the audit and the register.
2. Ask me only the questions you need answered. Then give a short build plan.
3. Build it. Add unit tests for the check functions using worked values you derive from the fetched regulation and VPP text.
4. Open it in a browser (Playwright is installed) and screenshot it to confirm it renders and the checks respond to moving the house.
5. Commit on the working branch. Don't open a pull request unless I ask.

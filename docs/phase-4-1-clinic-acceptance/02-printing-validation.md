# 02 — A4 prescription validation

**Digital A4 layout passed. Physical printing and the native print dialog were not verified.** macOS reported no configured printer or default destination.

The controlled test generated an approved prescription through the normal API using a fictional patient and 24 fictional medicine labels. Each row contained about 250 characters of wrapped instructions and a distinct ending marker. The output was served as an inline PDF.

| Check | Digital evidence |
|---|---|
| Paper size and margins | All four PDF pages measured **595.28 × 841.89 points** (A4). The extracted text stayed within x 48–550 and y 64–817 points. The first-page colored header extends to the page edge. |
| Page breaks | **6, 8, 8 and 2** complete rows by page. Each title and its instruction ending were found on the same page. Continuation pages included the patient identifier and prescription version. |
| Prescriber and patient information | PDF text and first-page render showed the clinic name/address/contact, doctor name/specialty/registration, patient name/code/age/recorded sex/mobile, visit date and version. |
| Signature area | Last-page render showed the signing line above the doctor name and approval label, below the instructions, follow-up and tests. This line is for clinic use; it is not a digital signature. |
| Browser workflow | Chrome automation retrieved the approved version as an inline `application/pdf`. PDFKit extracted and rendered the digital output. The OS print dialog, scaling and paper-feed behavior were not in that check. |

**On the clinic workstation:** use the browser and printer model intended for the pilot. Print both one short and the 24-row fictional prescription on A4 at 100% first; if the driver needs “Fit to printable area,” record that setting. Compare page count, order, color/grayscale readability, margins, row wrapping, patient/version headings, and whether a pen signature fits. Record device, driver, browser, paper, scale, and observed issues. The full-bleed header can be clipped by non-borderless printers; grayscale and unusual glyphs need real-device checks.

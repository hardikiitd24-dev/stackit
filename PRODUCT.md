# Product
<!-- impeccable:product-schema 1 -->

## Platform
web

## Users
Everyday people worldwide (English-language site, no regional scripts): students, job seekers, families, freelancers and small-business owners who must hand documents to someone else: a university or job portal, a government or visa form, a bank, a landlord. Often on a phone or shared laptop, mid-task with a deadline ("upload under 2 MB as PDF"). Typical files: passport and ID scans, transcripts, CVs in Word, lease agreements, lecture slides, phone photos of paper.

## Product Purpose
One place for every everyday document tool (convert to/from PDF, Office-to-Office, organize pages, compress, OCR, edit and sign, protect, images, read/translate). The person drops a file and the most likely tools are ranked for that file, so they reach the right tool without knowing its name. Success: the right tool is the first suggestion most of the time, and the job is done in one screen.

## Positioning
Other tool sites make you choose a tool first, then upload. DocDrop reverses it: drop first, and it reads the file (type, size, page count, scanned or not, password) plus your own past picks, then suggests. Common upload rules (size caps, PDF-only, photo + signature) are first-class.

## Operating Context
Used on mobile data and mid-range phones as much as on laptops; often in a hurry, sometimes on a shared or public computer. Files come from WhatsApp downloads, phone camera, Google Drive, email attachments.

## Capabilities and Constraints
- In-browser and really working in v1: merge, split, reorder/rotate/delete pages, images to PDF, compress images, HEIC → JPG (where the browser can decode), PDF page count / scan / password detection.
- Simulated in v1 (need a server): Word/PowerPoint/Excel ↔ PDF, OCR, AI summary/translate.
- Popularity numbers used for ranking are samples until real anonymous counts exist; must be labelled.
- Personal pick history is stored only in the visitor's browser.
- Undecided: product name (to be proposed), hosting, file retention policy for server tools, pricing.

## Brand Commitments
None yet. Working name "DocDrop" is a placeholder; the user asked for name proposals.

## Stack
delegated: React + Vite static build (needed for the Stageshow demo kit), hostable anywhere.

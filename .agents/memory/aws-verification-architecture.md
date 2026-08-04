---
name: AWS verification architecture
description: Identity verification stack replaced IDAnalyzer with Amazon Rekognition + Textract
---

# AWS Verification Architecture

## Rule
Identity verification uses AWS services, not IDAnalyzer. IDAnalyzer is still present in the codebase (`lib/idAnalyzer.ts`) but only `fuzzyNameMatch` is imported from it; all API calls go to AWS.

## Services used
- **Rekognition `CompareFaces`**: selfie vs ID card face comparison. Minimum similarity ≥ 80 (0–100 scale).
- **Textract `DetectDocumentText`**: raw OCR on ID card (parses NOM / PRÉNOM labels) and carte grise (parses C.1 / TITULAIRE label).

## Why
IDAnalyzer failed to OCR West African cartes grises (C.1 owner field returned empty). Rekognition is more accurate for face matching than IDAnalyzer's `security_low` profile (which accepted a 0.485 score).

## How to apply
- AWS credentials needed: `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`.
- Implementation: `artifacts/api-server/src/lib/awsVerification.ts`.
- Route: `artifacts/api-server/src/routes/verification.ts` — imports `compareFaces`, `extractIdCardName`, `extractCarteGriseName`, `isAwsConfigured` from awsVerification.
- DB has `verificationPendingReview` (boolean) and `verificationReviewReason` (text) columns on `users` table for manual review fallback when OCR fails.

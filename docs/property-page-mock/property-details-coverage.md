<div dir="rtl">

# כיסוי נתונים: מוק דף נכס

> נקרא מהמסד של receiver-assets לקריאה בלבד (Supabase Management API), עבור 29 הנכסים הפעילים ב-`listings.csv`. ערך חסר = `null`, ולא הומצא שום ערך. "פורש" = ערך שחולץ מהכותרת `properties.name` ומסומן בקובץ ב-`parsed:`.

| שדה | כיסוי | מתוכם פורש | עמודת מקור |
| --- | --- | --- | --- |
| מחיר מינימום `min_price` | 2/29 | — | `properties.min_price` |
| קומה `floor` | 13/29 | 10 | `property_appraisal_facts.floor` (3); פורש מ-`properties.name` (10) |
| קומות בבניין `building_floors` | 3/29 | — | `property_appraisal_facts.building_floors` |
| סוג נכס `features.property_type` | 29/29 | — | `properties.property_type` |
| חדרים `features.rooms` | 8/29 | — | `properties.rooms` (7); `property_appraisal_facts.rooms` (1) |
| שטח `features.area_sqm` | 7/29 | — | `properties.size_sqm` |
| שטח רשום `features.registered_area_sqm` | 2/29 | — | `property_appraisal_facts.registered_area_sqm` |
| שטח ברוטו `features.gross_area_sqm` | 5/29 | — | `property_appraisal_facts.gross_area_sqm` |
| שטח מגרש `features.plot_area_sqm` | 3/29 | 2 | `property_appraisal_facts.extras` "שטח מגרש רשום" (1); פורש מ-`properties.name` (2) |
| מרפסת `features.balcony` | 2/29 | — | `property_appraisal_facts.checks` / `extras` |
| חניה `features.parking` | 4/29 | 1 | `property_appraisal_facts.parking_spaces` / `checks` (3); פורש מ-`properties.name` (1) |
| מעלית `features.elevator` | 3/29 | — | `property_appraisal_facts.has_elevator` |
| ממ"ד `features.mamad` | 3/29 | — | `property_appraisal_facts.checks` |
| מחסן `features.storage` | 4/29 | 2 | `property_appraisal_facts.checks` / `extras` (2); פורש מ-`properties.name` (2) |
| שנת בנייה `features.year_built` | 1/29 | — | `property_appraisal_facts.year_built` |
| מצב הנכס `features.condition` | 3/29 | — | `property_appraisal_facts.finish_level` / `extras` "רמת גמר" |
| כיווני אוויר `features.aspects` | 4/29 | — | `property_appraisal_facts.aspects` |
| מצב משפטי: זכויות | 4/29 | — | `property_appraisal_facts.extras` (legal: זכויות) |
| מצב משפטי: חריגות בנייה | 3/29 | — | `property_appraisal_facts.has_building_violations` |
| מצב משפטי: תפוסה | 4/29 | — | `property_appraisal_facts.occupancy` / `extras` "אכלוס" |
| מצב משפטי: משכנתא/שעבודים | 2/29 | — | `property_appraisal_facts.has_mortgage` |
| מצב משפטי: הערות רשם | 6/29 | — | `property_appraisal_facts.has_registry_notes` |
| מצב משפטי (לפחות שדה אחד) | 6/29 | — | `property_appraisal_facts` |
| כונס: שם `receiver.name` | 9/29 | — | `receivers.name` דרך `properties.receiver_id` |
| כונס: משרד `receiver.office` | 29/29 | — | `properties.law_firm` |
| כונס: טלפון `receiver.phone` | 14/29 | — | `properties.lawyer_phone` |
| כונס: מייל `receiver.email` | 25/29 | — | `properties.lawyer_email` |
| כונס: טלפון או מייל | 29/29 | — |  |
| מסמכים `documents` (נכסים עם מסמך אחד לפחות) | 15/29 | — | `property_documents` (file_name, doc_type); בלי תמונות |
| קישור למקור `source_url` | 0/29 | — | אין עמודה כזו במסד. `properties.document_url` ריק בכל 31 הנכסים |

סה"כ 43 מסמכים ב-15 נכסים. אף אחד מהם לא מסומן `approved_for_publish`, ולכן `url = null` בכל המסמכים.

## הערות

- **נתוני שמאות:** קיימים רק ל-6 נכסים (כולם `status = approved`): הרצליה פיתוח `2a5213f7`, ירושלים/אברהם ניסן `c8db69e2`, כפר ורדים `db80d2c6`, מזכרת בתיה `09999c49`, פתח תקווה/ניר `9a64b132`, ראשון לציון/מושעא `515851d9`. כל מאפייני הנכס (4×2) והמצב המשפטי מגיעים משם.
- **טקסט גולמי:** הטבלאות `source_documents`, `admin_source_documents` ו-`property_sources` ריקות, ו-`property_documents.extracted_text` ריק בכל השורות. לכן אין טקסט מודעה או מסמך שממנו אפשר לפרש עוד שדות, והמקור היחיד לפירוש הוא הכותרת `properties.name`.
- **מחיר מינימום:** באבן יהודה `40aeec65` הכותרת מציינת שני מחירי מינימום (3,940,000 ₪ ו-3,690,000 ₪, אחד לכל מגרש). לא הוכנס ערך יחיד, והפרטים ב-`notes`.
- **קומה בירושלים `c8db69e2`:** הכותרת אומרת "דירת קרקע" והשמאי כותב קומת קרקע, אבל לפי השמאות בנסח היא רשומה "ראשונה". נבחר 0, והסתירה מתועדת ב-`notes`.
- **כונס `09999c49`:** יש אי-התאמה בין `properties.law_firm` / `lawyer_phone` לבין רשומת `receivers`. נבחרו הערכים של הנכס, והפרטים ב-`notes`.
- **פרטיות:** לא נכללו שמות, תעודות זהות או טלפונים של בעלים או חייבים. הסיומת "| טלפון נוסף: …" בכותרת של הודיה `7e7cddd0` לא הוכנסה.

</div>

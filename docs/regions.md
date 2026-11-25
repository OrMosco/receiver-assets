<div dir="rtl" lang="he">

# אזורים ורשויות: תשתית למפה ולהתראות

נכתב ב-25/11/2026 עבור ענף `feat/regions` (מיגרציה `026_regions.sql`).

## מטרת השינוי

בניית תשתית גיאוגרפית אחודה במסד הנתונים ובאתר עבור חלוקת הארץ לאזורים ולרשויות מוניציפליות:

1. **מפה (Personal Fronti):** שכבת גבולות אזורים קלה ומפושטת ב-Mapbox, לחיצה על אזור לזום וסינון נכסים לפי `region_id`.
2. **התראות (שלב ב'):** בחירת אזור אחד או יותר על המפה (עם אפשרות לרדת לרמת רשות מוניציפלית), כחלופה או הרחבה לבחירת ערים היום.

## מקור הנתונים

- קובץ מקור: `data/municipalities-regions.geojson` (2.5MB, 286 רשומות ב-WGS84).
- החלוקה מבוססת על גבולות מוניציפליים ו-15 אזורי העלות של לשכת השמאים (3 מהם בתוך תל אביב).
- תסריט ייצור התוצרים: `scripts/build-regions.py`.

## מבנה בסיס הנתונים (`migrations/026_regions.sql`)

המיגרציה מפעילה את PostGIS בסכמה `extensions` ומוסיפה:

- **`regions`:** 13 אזורים (`id` טקסטואלי כגון `tel_aviv`, `gush_dan`, `sharon`, `name_he`, `sort_order`, נקודת תווית `label_lat` / `label_lng` פנימית לפוליגון הראשי, ו-`bbox` בפורמט `[west, south, east, north]`).
- **`municipalities`:** 233 רשויות עם פוליגונים מסוג `geometry(MultiPolygon, 4326)`, אינדקס GiST (`municipalities_geom_gist_idx`), שיוך ל-`region_id` ושדה `region_basis`. המזהים הם UUIDv5 דטרמיניסטיים לפי שם הרשות.
- **שיוך נכסים (`properties.region_id`, `properties.municipality_id`):**
  - מתעדכן אוטומטית בטריגר `properties_assign_region` (`BEFORE INSERT OR UPDATE OF lat, lng`).
  - קודם בדיקת הכלה מדויקת (`ST_Covers`).
  - אם הנקודה מחוץ לכל פוליגון (למשל קו חוף או סטייה קלה בגיאוקוד), מתבצע חיפוש של הרשות הקרובה ביותר במרחק של עד 2 ק"מ (`ST_DWithin` על `geography`).
  - אם `lat` או `lng` מתרוקנים (`NULL`), גם `region_id` ו-`municipality_id` מתאפסים.
  - שני השדות חשופים בתצוגה הציבורית `properties_with_days_left` (וב-`GRANT SELECT` ל-`anon`), ונעולים ב-`properties_guard_publication()` עבור נכסים שכבר אושרו (`reviewed_at IS NOT NULL`).
- **הכנה להתראות (`subscriber_preferences.region_id`):** עמודה אופציונלית עם הפניה ל-`regions(id)` ועדכון אילוץ `subscriber_preferences_has_target` כך שיספיק לפחות אחד מבין `area_id`, `address`, או `region_id`. התנהגות ההרשמה והתאמת ההתראות (`subscribe_to_alerts`, `preference_matches_property`) לא שונתה בשלב זה.
- **RLS והרשאות:** קריאה פתוחה ל-`anon` ול-`authenticated` על `regions` ו-`municipalities`; כתיבה ל-`service_role` (והבעלים) בלבד.

## זריעה והרצה (`db/seed_regions.sql`)

קובץ `db/seed_regions.sql` (מיוצר אוטומטית על ידי `scripts/build-regions.py`) מבצע upsert אידמפוטנטי ל-13 האזורים ול-233 הרשויות, ולאחר מכן `UPDATE` להשלמת `region_id` ו-`municipality_id` לכל הנכסים הקיימים שיש להם `lat` ו-`lng` (תוך השבתה זמנית של `properties_before_write` כדי לא לשנות `updated_at`).

מכיוון שמיגרציה `025` שמורה לענף חשבונות המשתמשים (PR 47), מיגרציה זו ממוספרת `026`.

## קבצי מפה סטטיים (`web/public/geo/`)

- **`web/public/geo/regions.geojson`** (~184KB): 13 פוליגונים מאוחדים לפי אזור, מפושטים תוך שמירת טופולוגיה (`mapshaper`, 45%, דיוק 5 ספרות עשרוניות), כולל `id`, `name_he`, `sort_order`, `label_lat`, `label_lng`, `bbox`.
- **`web/public/geo/municipalities.geojson`** (~486KB): 233 פוליגוני רשויות מפושטים (`mapshaper`, 35%, דיוק 5 ספרות עשרוניות), כולל `id`, `name_he`, `region_id` עבור בחירת תת-אזורים בבורר ההתראות.

## סייגים והחלטות

- **51 רשומות ללא גיאומטריה הושמטו:** מתוכן 50 שטחי "ללא שיפוט" (ללא גיאומטריה וללא אזור), ורשומה אחת של **צור הדסה** שמשויכת במקור ל-`jerusalem_surroundings` אך מופיעה ללא גיאומטריה בקובץ המקור.
- **איחוד תל אביב - יפו לאזור אחד:** קובץ המקור מחלק את תל אביב ל-3 אזורי עלות (`tlv_north_yarkon`, `tlv_center`, `tlv_south_east`), אך לשלושתם מופיע בדיוק אותו פוליגון עירוני. במודל המפה אוחדו לאזור אחד (`tel_aviv`, "תל אביב - יפו") ולשורה אחת ב-`municipalities` (ולכן 233 רשויות ייחודיות ו-13 אזורים). אם יתקבלו בעתיד גבולות פנימיים לתל אביב, ניתן יהיה לפצל אותם.
- **89 רשויות מסומנות כ-`estimated`:** השיוך שלהן לאזור נעשה בהערכה כי המקור לא כיסה אותן ישירות (נשמר בעמודה `region_basis`). למפה החלוקה מספיקה; מומלץ לעבור על הרשימה בהמשך.
- **עלויות בנייה אינן נשמרות:** שדות העלות בקובץ המקור (`low_rise`, `high_rise`, `tower`, `underground` וכו') הושמטו בשלב זה.

</div>

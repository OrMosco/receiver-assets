# Manual Tracking Database (older Notion DB)

The earlier manual Notion database "Receiver of assets: property tracking" (*Kones Nekhasim - Ma'akav Nekhasim*). It was the project's original data store, and the [roadmap](../roadmap.md) refers to it as "the existing data store". Exported 20/10/2026, with all 12 records. Its fields informed the intake spec ([property-intake-and-data-accuracy.md](../property-intake-and-data-accuracy.md), section 3). Its data problems (a duplicate, a placeholder date, a minimum price of 0, a placeholder lawyer) are used there as examples. What to do with these records is still an open question.

## Schema
| Field (Hebrew) | English | Type |
|---|---|---|
| נכס | Property (title) | title |
| כתובת | Address | text |
| עורך דין | Lawyer | text |
| אימייל | Email | email |
| סכום מינימלי | Minimum amount (₪) | number |
| תאריך מכרז | Auction date | date |
| גודל | Size | text |
| מסמך מעורך הדין | Document from the lawyer | url |
| השוואת שוק | Market comparison | text |
| מחיר ממוצע למר | Average price per m² (₪) | number |
| הצעה מומלצת | Recommended bid | number |
| סטטוס | Status: new / waiting to send / email sent / reply received / not relevant | select |

## Records
No record had a document URL or a recommended bid filled in. Empty cells were empty in Notion.

| # | Property | Address | Lawyer | Email | Min. amount (₪) | Auction date | Size | Avg ₪/m² | Status |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Residential apartment, HaGibor HaAlmoni 36, Tel Aviv | HaGibor HaAlmoni 36, Tel Aviv | Adv. David Maor / Adv. Shahover Menashe | maor@law-d.com | | 2026-07-01 | | 30,000 | New |
| 2 | Rights in an apartment, Eliyahu HaNavi 52, Rosh HaAyin | Eliyahu HaNavi 52, Rosh HaAyin | Adv. Avri Kantrovich / Adv. David Biton | avrik.law@gmail.com | | 2026-07-30 | | 19,500 | New |
| 3 | 5-room residential apartment, Ma'apilei Egoz 35, Beit She'an | Ma'apilei Egoz 35, Beit She'an | Karmit Shahiber / Yoni Shamil | karmit.law@gmail.com | 1,000,000 | 2026-07-15 | | 10,500 | New |
| 4 | Rights, Mesilat Wolfson 23-25, Tel Aviv | Mesilat Wolfson 25-23, Tel Aviv | Adv. Irit Resles / Adv. Inbar Shmueli Abuav / Adv. Yair Shiber | Irit.resles@gmail.com | | 2026-08-02 | | 47,500 | New |
| 5 | Family house, Romanelli 15, Shikun Dan | Romanelli 15, Shikun Dan, Tel Aviv | Adv. Michael Weiss / Adv. Yom Tov Korin / Adv. Mia Reshel-Arbel | Mralaw1996@gmail.com | | 2026-08-02 | | 42,500 | New |
| 6 | Detached house, HaShaked 2, Moshav Netaim | HaShaked 2, Moshav Netaim | Adv. Zion Smoha / Adv. Ilan Harel | | 6,000,000 | 2026-07-21 | | | New |
| 7 | Rights, Yitzhak Elhanan 18, Tel Aviv | Yitzhak Elhanan 18, Tel Aviv | "Same receivers" (placeholder) | | | | | | New |
| 8 | Rights, Gordon 5, Netanya | Gordon 5 (Borochov neighborhood), Netanya | Adv. VHL Weinstein / Adv. Yoav Wexelman | | | | | | New |
| 9 | Penthouse, Movshovitz 13, Herzliya | Movshovitz 13, Herzliya | Adv. Yair Tzadok, 22 Ben Gurion St., Herzliya | | | | | | New |
| 10 | Rights, Yitzhak Elhanan 18, Tel Aviv (**duplicate of #7**) | Yitzhak Elhanan 18, Tel Aviv | "Same receivers" (placeholder) | | 0 | 2026-01-01 (likely placeholder) | | | New |
| 11 | Apartment and a unit (room), Emil Zola 12, Tel Aviv | Emil Zola St. 12, Tel Aviv | Adv. Haim Ben Yaakov | tamirg@bysd.co.il | | 2026-07-16 | Ground-floor apartment (gush 7078, helka 106, sub-parcel 2) + unit/room (gush 7078, helka 106, sub-parcel 3) | | Waiting to send |
| 12 | Land at Hof HaTkhelet, Herzliya, parcel 282, gush 6607 | Hof HaTkhelet, Herzliya | Adi Kriegel | kriegel@netvision.net.il | 5,958,000 | 2026-07-09 | 662 m² | | Waiting to send |

## Market comparison notes (as recorded)
These are rough, manually gathered comparables. They are not verified valuations.
- **#1 HaGibor HaAlmoni 36 (Yad Eliyahu, Tel Aviv):** HaGibor HaAlmoni 43 → 1,270,000 (2013); HaGibor HaAlmoni 62 → 1,150,000 (2012). Market today ₪25,000–35,000/m². Average apartment: ₪3.5–5M.
- **#2 Eliyahu HaNavi 52 (Psagot Afek, Rosh HaAyin):** Eliyahu HaNavi 52, 5 rooms, 140 m² → 2,500,000; Eliyahu HaNavi 46, 5 rooms, 146 m² → 2,590,000; duplex 170 m² → 3,780,000. Average ₪17,000–22,000/m².
- **#3 Ma'apilei Egoz 35 (Kiryat Rabin, Beit She'an):** Ma'apilei Egoz 27, 5 rooms, 135 m² → 1,560,000; Ma'apilei Egoz 23 → 1,200,000 (05/2024); 5 rooms 118 m² → 1,360,000. Average ₪9,000–12,000/m². Market value about 1.4–1.6M.
- **#4 Mesilat Wolfson 23-25 (central Tel Aviv):** no specific transactions on the street. Area average ₪40,000–55,000/m². Rights in the property = potential for additions and development. High upside depending on planning status.
- **#5 Romanelli 15 (Shikun Dan, Tel Aviv):** Romanelli 15, 4 rooms, 127 m² → 1,816,210 (2005); a 5-room 154 m² apartment on Madlan today → 7,690,000. Detached house: 7–12M. Price ₪35,000–50,000/m².

*Name transliterations are best-effort from the Hebrew.*

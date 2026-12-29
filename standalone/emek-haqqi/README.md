# Kadr və əmək haqqı

**Yenilənmə (bir dəfə qurulur, sonra kiçik fayl):** proqram açılanda `https://jobmatch.az/kadr-update/latest.json` ünvanına baxır; yeni versiya varsa üstdə «İndi yenilə» çıxır (məlumata toxunulmur).
Yeni versiya hazırlamaq: `package.json`-da `version`-u artırın → `npm run update:publish "nə dəyişdi"` → `public/kadr-update/` fayllarını commit edib JobMatch release ilə serverə yükləyin.
Quraşdırılmış proqram (Electron qabığı) dəyişmədikcə yenidən quraşdırmaq lazım deyil. Server olmayanda: «Ayarlar → Yenilik faylını seç…».

**Bölmələr:** İşçilər (kart: FİN, vəsiqə, vəzifə, departament/şöbə, müqavilə, maaş, IBAN) · Kadr əmrləri (34 növ, reyestr, çap, «Tətbiq et» kartı və davamiyyəti dəyişir) ·
Məzuniyyət qrafiki (departament yüklənməsi və xəbərdarlıqlar) · Tabel · Növbə cədvəli (növbə növləri, təkrarlanan qrafik, istirahət/ardıcıllıq/minimum say yoxlamaları) · Ştat planı (plan/dolu/boş, maaş vilkəsi, büdcə) · Sənədlər (əmək müqaviləsi, əlavə, arayış, maddi məsuliyyət, məxfilik) · Struktur ·
Aylıq maaş (haqq-hesab vərəqəsi, Excel, bank reyestri) · 13 hesablayıcı · Ayarlar (şirkət, ehtiyat nüsxə).
Məlumat istifadəçi qovluğunda `data.json` faylındadır; hər gün ehtiyat nüsxə alınır (son 14). Aşağıdakı hissə proqramın ilk versiyasının təsviridir.


**Bölmələr:** 1) *Aylıq maaş hesablaması*: işçilərin maaş cədvəli (davamiyyət, məzuniyyət, xəstəlik, artıq iş, mükafat, tutulma, avans), haqq-hesab vərəqəsi, Excel cədvəli və bank reyestri;
2) *İşçilər*: siyahı (FİN, vəzifə, şöbə, işə qəbul, maaş, vergi güzəşti, IBAN), Excel-dən kopyalayıb yapışdırma; 3) *Hesablayıcılar*: 13 hesablama (işçi seçəndə məlumatlar dolur);
4) *Ayarlar*: şirkət məlumatı və ehtiyat nüsxə. Kadr əmrləri, vakansiya, işə qəbul, performans və s. daxil deyil.
Məlumat istifadəçi qovluğunda `data.json` faylında saxlanır, hər gün ehtiyat nüsxə alınır (son 14).

Azərbaycan Əmək və Vergi Məcəlləsinə görə 13 hesablama (2026-cı il dərəcələri): maaş (gross ↔ net, işəgötürən xərci, super-gross), məzuniyyət,
məzuniyyət kompensasiyası, orta əmək haqqı, ixtisar/xitam, son haqq-hesab, iş günləri, hamiləlik və doğuş, xəstəlik müavinəti, iş stajı,
artıq iş/gecə/boşdayanma, tutulmalar, ƏDV və vergilər. Nəticə Excel (.xlsx) və ya PDF (çap) kimi saxlanılır.

İnternetsiz işləyir, heç bir məlumat göndərilmir. Hesablama məntiqi `src/lib` qovluğundadır.

## Qurmaq
```
npm install
npm test            # hesablama testləri
npm run start       # proqramı pəncərədə aç (Electron)
npm run pack:mac    # macOS (Apple silikon və Intel) → release/
npm run pack:win    # Windows x64 → release/
```

## macOS-də ilk açılış
Proqram imzalanmayıb. Zip-i açın, proqramı **Applications** qovluğuna atın, ilk dəfə sağ klik → **Open** (Aç) → **Open**.
Bloklanırsa: `xattr -cr "/Applications/Emek haqqi hesablayicisi.app"`.

## Dərəcələrin yenilənməsi
Vergi və sığorta dərəcələri `src/lib/salary.ts` (DEFAULT_TAX_PARAMS), məzuniyyət/ixtisar qaydaları `src/lib/hr-calc.ts` faylındadır.

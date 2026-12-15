# Azericard (ABB) kartla ödəniş: qoşulma qaydası

Azericard processing mərkəzi (ABB bankı üçün) saytın elektron kommersiya sisteminə inteqrasiyası üçün aşağıdakıları tələb etdi:
**Callback URL** və **RSA public key (2048)**. Kod hazırdır, amma bankın texniki sənədi ilə uyğunluq təsdiqlənməyənədək **bağlıdır**.

## 1. Bankın istədiyi iki məlumat

**Callback URL** (bank ödənişin nəticəsini bura POST edir):

```
https://jobmatch.az/api/joblink/pay/azericard/callback
```

- Protokol: **https**, standart port (443). http istifadə edilmir.
- Alıcının brauzeri bankdan bu ünvana qayıdır (BACKREF): `https://jobmatch.az/api/joblink/pay/azericard/return?order=<sifariş>`. Bank bu ünvanı sorğuda alır, ayrıca tələb etməsə də eyni domendə olduğunu bildirin.

**RSA public key 2048:**

```
bash scripts/azericard-keys.sh
```

Skript `azericard-keys/private.pem` (gizli, 600) və `azericard-keys/public.pem` yaradır. Bankа **yalnız public.pem**-in mətni göndərilir. Private key heç yerə göndərilmir və repoya əlavə edilmir (`azericard-keys/` qovluğunu `.gitignore`-a əlavə edin).

## 2. Sayt tərəfində parametrlər

Bank test məlumatlarını (gateway ünvanı, terminal, bankın public key-i) verəndən sonra:

| Dəyişən | Nədir |
|---|---|
| `PAYMENT_PROVIDER` | `azericard` |
| `AZERICARD_GATEWAY_URL` | bankın ödəniş ünvanı (https) |
| `AZERICARD_TERMINAL` | terminal nömrəsi |
| `AZERICARD_MERCH_NAME` | mağaza adı (boşdursa `JobMatch`) |
| `AZERICARD_MERCH_URL` | `https://jobmatch.az` |
| `AZERICARD_PRIVATE_KEY` | **secret**: `private.pem` (PKCS#8). `npx wrangler secret put AZERICARD_PRIVATE_KEY < azericard-keys/private.pem` |
| `AZERICARD_BANK_PUBLIC_KEY` | bankın callback imzasını yoxlamaq üçün public key (SPKI, `BEGIN PUBLIC KEY`) |

Açarlar bir sətirdə `\n` ilə də yazıla bilər.

## 3. Bankın sənədi ilə yoxlanmalı olanlar (qapı)

`developer.azericard.com` bot yoxlaması arxasındadır və kod yazılanda oxunmadı. Ona görə `lib/azericard.ts` içindəki
`AZERICARD_SPEC` **təsdiqlənməyib** (`confirmed: false`) və bu halda alıcı bankın səhifəsinə **göndərilmir**, callback qəbul edilmir.

Sənədlə tutuşdurun və lazım olsa düzəldin:

1. **Sorğu sahələri** (AMOUNT, CURRENCY, ORDER, DESC, MERCH_NAME, MERCH_URL, TERMINAL, EMAIL, TRTYPE, COUNTRY, MERCH_GMT, TIMESTAMP, NONCE, BACKREF, LANG) və adları.
2. **Sorğu imzası** (`P_SIGN`): hansı sahələr, hansı sıra ilə, uzunluq+dəyər formatı, SHA-256 ilə RSA PKCS#1 v1.5 və hex çıxışı (`requestSignFields`).
3. **ORDER formatı** (burada 17 rəqəmli nömrə), **AMOUNT** (`3.54`), **TIMESTAMP** (UTC `YYYYMMDDHHMMSS`), **NONCE** uzunluğu.
4. **Callback sahələri**, imzalanan sahələrin sırası (`callbackSignFields`), "ödənildi" şərti (`ACTION` və `RC`).
5. Gateway ünvanları (test və real), test kartları.

Hamısı uyğundursa `AZERICARD_SPEC.confirmed = true` edin, `npm test` işlədin, sonra test mühitində bütün axını yoxlayın.

## 4. Sınaq

1. `PAYMENT_PROVIDER=azericard` və test parametrləri ilə “Paketlər” → “Bank səhifəsində ödə”.
2. Bankın test kartı ilə uğurlu və uğursuz ödəniş.
3. Ödənişdən sonra paket aktivləşir, "Ödənişlər" siyahısında görünür, müqavilə yaranır.
4. Callback-i təkrar göndərin: paket ikinci dəfə aktivləşməməlidir (sifariş yalnız `created` halındaykən işlənir).
5. Məbləği dəyişdirilmiş callback rədd edilməlidir.

## 5. Təhlükəsizlik

- Kartın nömrəsi saytda və serverdə **yazılmır və saxlanmır**: alıcı bankın səhifəsində yazır.
- Callback yalnız bankın **imzası düzgün olanda** alıcının sifarişi kimi qəbul edilir; sonra məbləğ və sifariş nömrəsi saytda saxlanan sifarişlə tutuşdurulur.
- Private key yalnız secret saxlanışında (Cloudflare secret) durur.
- Avtomatik yenilənmə (kartın tokenlə təkrar çıxılması) bu inteqrasiyaya daxil deyil: bank səhifəsindən ödənişdə `autoRenew` söndürülüb. Bankdan rekurrent ödəniş və token icazəsi ayrıca soruşulmalıdır.

## 6. Bank məktubuna cavab (reply all)

Bax: `docs/AZERICARD_REPLY.md`.

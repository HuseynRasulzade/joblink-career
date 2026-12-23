# Azericard (ABB) kartla ödəniş: qoşulma qaydası

Bank (ABB / Azericard) test konfiqurasiyasını və nümunə skriptlərini göndərdi (2026-12-22). Kod həmin nümunələrə görə yazılıb və testlərdə
bankın öz Java nümunəsindəki imza sətri ilə üst-üstə düşür.

## Bankın verdikləri
- Test gateway: `https://testmpi.3dsecure.az/cgi-bin/cgi_link`
- Terminal (həm standart e-comm, həm Apple Pay / Google Pay): `17204971`
- Bankın public key-i (callback imzasını yoxlamaq üçün): `test_config_integration.txt` faylında.
- Callback **server-to-server** göndərilir və bankın öz tərəfində statik ayarlanır (BACKREF ilə yox).

## Saytın ünvanları (bankın tərəfində qeydiyyatdan keçməlidir)
- Callback (POST): `https://jobmatch.az/api/joblink/pay/azericard/callback`
- BACKREF (müştərinin brauzeri qayıdır): `https://jobmatch.az/api/joblink/pay/azericard/return?order=<sifariş>`

## Serverdə `/etc/jobmatch/env` içinə yazılacaq sətirlər
```
PAYMENT_PROVIDER=azericard
AZERICARD_GATEWAY_URL=https://testmpi.3dsecure.az/cgi-bin/cgi_link
AZERICARD_TERMINAL=17204971
AZERICARD_MERCH_NAME=JobMatch
AZERICARD_MERCH_URL=https://jobmatch.az
AZERICARD_PRIVATE_KEY=<bizim private key (PKCS#8), bir sətirdə, sətir keçidləri \n ilə>
AZERICARD_BANK_PUBLIC_KEY=<bankın public key-i, bir sətirdə, \n ilə>
```
Açarı bir sətrə çevirmək: `awk 'NF {printf "%s\\n", $0}' faylın_adı.pem`. Sonra `systemctl restart jobmatch`.

`AZERICARD_PRIVATE_KEY` **bankа göndərdiyiniz public key-ə uyğun gələn** private key olmalıdır. Uyğunluğu yoxlamaq:
```
openssl pkey -in private.pem -pubout
```
Çıxış banka göndərdiyiniz public key ilə eyni olmalıdır.

## Sorğu (bankın nümunəsinə görə)
Forma sahələri: AMOUNT, CURRENCY, ORDER, DESC (yalnız latın hərfləri), MERCH_NAME, MERCH_URL, TERMINAL, EMAIL, TRTYPE=1, COUNTRY=AZ,
MERCH_GMT=+4, TIMESTAMP (UTC), NONCE, BACKREF, LANG, M_INFO (brauzer məlumatı, base64), P_SIGN.

`P_SIGN` = hex( RSA-SHA256( len+AMOUNT, len+CURRENCY, len+TERMINAL, len+TRTYPE, len+TIMESTAMP, len+NONCE, len+MERCH_URL ) ).
BACKREF imzaya **daxil deyil**.

## Callback
Bankın callback-də hansı sahələri imzaladığı nümunələrdə yoxdur. `lib/azericard.ts` içində `callbackSignCandidates` mümkün sıraları
sınayır; callback yalnız bankın **düzgün RSA imzası** olduqda qəbul edilir (saxta callback keçə bilməz). İlk test ödənişindən sonra:
- qəbul olunubsa, `matched` nömrəsinə uyğun siyahını saxlayıb qalanlarını silin;
- qəbul olunmayıbsa, server jurnalında (`journalctl -u jobmatch -n 50`) `Azericard callback not accepted … fields: …` sətrinə baxın: orada
  bankın göndərdiyi sahə adları var. Onları göndərin, düzgün sıranı yazarıq.

## Bankın test ssenariləri
1. **Adi e-comm ödəniş:** "Paketlər" → "Bank səhifəsində ödə" → bankın test kartı (kartlar: https://developer.azericard.com/#testing).
2. **Reversal (geri qaytarma):** admin hesabı ilə, brauzer konsolunda (admin kimi daxil olmuş səhifədə):
   ```js
   fetch("/api/joblink/admin/pay/azericard/reverse",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({orderId:"<sifariş id>"})}).then(r=>r.json()).then(console.log)
   ```
   Cavabda bankın cavabı (`bankAnswer`) qaytarılır. Sifariş id-ni ödənişdən sonrakı `?payment=<id>` ünvanında və ya bazada görmək olar.
3. **Google Pay (PAN only)** və 4. **Apple Pay (real kart):** bankın öz ödəniş səhifəsində olur, saytda əlavə iş yoxdur.

## Təhlükəsizlik
- Kartın nömrəsi saytda və serverdə **yazılmır və saxlanmır**.
- Private key yalnız serverin `env` faylında durur (fayl `640`, `root:jobmatch`). Heç yerə göndərilmir.
- Avtomatik yenilənmə (tokenlə təkrar çıxma) bu inteqrasiyaya daxil deyil.

**Kimə:** Mirkamand Seyidli, Azericard LLC (və məktubda olan bütün alıcılar, "Reply all")
**Mövzu:** Re: ABB / Azericard e-commerce inteqrasiyası, JobMatch (jobmatch.az)

Salam,

Azericard-ın inteqrasiya məktubuna əsasən test məlumatları üçün tələb olunan parametrləri təqdim edirik.

**1. Callback URL**
- `https://jobmatch.az/api/joblink/pay/azericard/callback`
- Protokol: **https** (standart port 443, http istifadə edilmir). POST metodu ilə qəbul edilir.
- BACKREF ünvanı: `https://jobmatch.az/api/joblink/pay/azericard/return` (alıcı bankın səhifəsindən bura qayıdır).

**2. RSA Public Key (2048)**

```
<<< azericard-keys/public.pem faylının tam mətni buraya >>>
```

Əlavə suallarımız:
1. Test mühiti üçün gateway ünvanı, terminal və bankın callback imzasını yoxlamaq üçün public key.
2. Callback-də hansı sahələr imzalanır və imzalanan sətir necə qurulur (P_SIGN sahələrinin sırası)?
3. Test kartları və uğursuz ödəniş ssenariləri.
4. Rekurrent (tokenlə təkrar) ödəniş və kartın saxlanması xidməti varmı, hansı şərtlərlə?

Qeyd: texniki yazışmada saytın proqramçıları da başlanğıcdan iştirak etsin deyə bu məktubu bütün alıcılara göndərirəm.

Hörmətlə,
JobMatch / Digilabs MMC

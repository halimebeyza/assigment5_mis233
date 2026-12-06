# Tasks API: Halime Beyza Eşgünoğlu, 2024502111

## Run it

    cp .env.example .env
    deno task dev        # API on http://localhost:8000
    deno task test       # all tests (43 tests)
    deno task check      # type-check (type control)
    deno fmt --check     # Format kontrolü
    deno lint            # Lint kontrolü

## Try it in a browser (given, not graded)

deno task ui:install # İlk seferde deno task ui:dev # http://localhost:5173 (WebSocket
canlı senkronizasyon destekli)

`ui/` is a small React page that calls your API (log in, add, advance and delete tasks).
Start the API first, then in a second terminal:

    deno task ui:install   # once
    deno task ui:dev       # UI on http://localhost:5173

The UI uses your routes exactly as described in the handout, so it starts to work as soon
as register, login and the task routes do.

## Design decisions (R8)

Tables, routes, and why. In your own words.

Users tablosu kullanıcıların id, unique email, passwordHash, role ve createdAt bilgilerini
tutar. Sessions tablosu Starter aşamasında oturum tokenlarını tutarken Bonus 7'de JWT ile
her istekte kullanmamıza gerek kalmadı. Tasks tablosunda ise her görevi userId ile bir
kullanıcıya bağladık. Zorunlu alanlara ek olarak görev detayları için description ve son
tarihi takip edebilmek için dueDate alanlarını ekledim.

POST /auth/ register rotası yeni kullanıcı kaydede, 201 döner ama aynı email varsa 409
döner. POST /auth/login giriş yapar ve token verir, 200 döner. /api/tasks* rotası önünde
requireAuth middleware olması sayesinde çalışır. /api/tasks listeleme ve ekleme yaparken
/api/tasks/:id okuma, güncelleme, silme yapar. Şifreleri bcrypt ile hashleriz buradaki
amaç veritabanı çalınsa bile şifrelerin düz metin gibi okunmasını engellemek. Yanlış email
ve şifre girişinin her ikisinde aynı 401 mesajı verilir ki insanlar deneyerek sistemdeki
kayıtlı e postaları öğrenemesin. Başkasının görevine 403 (Forbidden) değil de 404 (Not
Found) döndürürüz ki o id'nin var olduğu bile anlaşılmasın.

Gelen tüm body ve sorgu parametreleri (page, limit, status) Zod ile kontrol edilir, hatalı
veride sunucu çökmez ama 400 döner. Bütün hatalar tek bir ortak formatta döner, { error,
issues?, requestId? }. Unexpected 500 hatalar güvenlik amacıyla usera gösterilmez sadece
console.error şeklinde console'a yazılır.

## API with curl (R8)

One working `curl` command with its real output for every route.

```powershell
# 1. GET /health
curl.exe -s http://localhost:8000/health
# {"ok":true}

# 2. POST /auth/register
'{"email":"beyza@example.com","password":"secret123"}' | curl.exe -s -X POST http://localhost:8000/auth/register -H "content-type: application/json" --data-binary "@-"
# {"id":1,"email":"beyza@example.com"}

# 3. POST /auth/login
$login = '{"email":"beyza@example.com","password":"secret123"}' | curl.exe -s -X POST http://localhost:8000/auth/login -H "content-type: application/json" --data-binary "@-"
# {"token":"eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoidXNlciIsInN1YiI6IjEiLCJleHAiOjE3OTYzNzY1MjJ9.EwiImtDdTDAdrnSQPWBYY_BTuOK5pvbQ_S-0OD6-hQ4"}

# 4. GET /api/tasks
curl.exe -s http://localhost:8000/api/tasks -H "Authorization: Bearer $TOKEN"
# {"items":[{"id":1,"userId":1,"title":"Welcome!","status":"todo","priority":"medium","description":"First task created automatically on registration","dueDate":null,"attachment":null,"deletedAt":null,"createdAt":1796372921}],"page":1,"limit":20,"total":1}

# 5. POST /api/tasks
'{"title":"Finish Assignment 5","priority":"high","description":"Complete README and zip"}' | curl.exe -s -X POST http://localhost:8000/api/tasks -H "content-type: application/json" -H "Authorization: Bearer $TOKEN" --data-binary "@-"
# {"id":2,"userId":1,"title":"Finish Assignment 5","status":"todo","priority":"high","description":"Complete README and zip","dueDate":null,"attachment":null,"deletedAt":null,"createdAt":1796372922}

# 6. GET /api/tasks/2
curl.exe -s http://localhost:8000/api/tasks/2 -H "Authorization: Bearer $TOKEN"
# {"id":2,"userId":1,"title":"Finish Assignment 5","status":"todo","priority":"high","description":"Complete README and zip","dueDate":null,"attachment":null,"deletedAt":null,"createdAt":1796372922}

# 7. PUT /api/tasks/2
'{"title":"Finish Assignment 5","status":"done","priority":"high","description":"Done!"}' | curl.exe -s -X PUT http://localhost:8000/api/tasks/2 -H "content-type: application/json" -H "Authorization: Bearer $TOKEN" --data-binary "@-"
# {"id":2,"userId":1,"title":"Finish Assignment 5","status":"done","priority":"high","description":"Done!","dueDate":null,"attachment":null,"deletedAt":null,"createdAt":1796372922}

# 8. DELETE /api/tasks/2 (soft delete)
curl.exe -s -X DELETE http://localhost:8000/api/tasks/2 -H "Authorization: Bearer $TOKEN"
# {"ok":true}

# Bonus: POST /api/tasks/2/restore & GET /api/me/summary
curl.exe -s -X POST http://localhost:8000/api/tasks/2/restore -H "Authorization: Bearer $TOKEN"
# {"id":2,"userId":1,"title":"Finish Assignment 5","status":"done","priority":"high","description":"Done!","dueDate":null,"attachment":null,"deletedAt":null,"createdAt":1796372922}

curl.exe -s http://localhost:8000/api/me/summary -H "Authorization: Bearer $TOKEN"
# {"todo":1,"in-progress":0,"done":1}
```

## My own log (R8)

At least five real things that went wrong or surprised you, with the exact error message.

1- deno task check komutu hatası

-deno task check yerine deno test check yazdım. -error: Import '.../starter/check' failed,
not found. -deno test doğrudan test dosyası arıyor; deno.json içindeki scripti çalıştırmak
için deno task check yazmam gerekiyormuş. Ben iki komut benzediği için bu yazım hatasını
yaptım. -Çözmek için deno task test ve deno task check şeklinde olması gerektiği gibi
çalıştırdım.

2- Git kurulumu yaptım ama terminalde tanınmadı.

-error: git : The term 'git' is not recognized as the name of a cmdlet... -Git'i kurarken
VS Code açık olduğu için PATH güncellenmedi ve kapatıp açmam gerekti. Bu sayede düzeldi.

3- Failed to fetch

-Backend terminalini kapatınca Failed to fetch gördüm -React arayüzü açıkken API
sunucusunu kapatınca ekranda Failed to fetch çıkt. Yapay zekaya sorarak Frontend ve
Backend'in birbirine HTTP ile bağlı iki ayrı program olduğununu öğrendim.

4- test dosyası tests şeklinde yazmam

-tests/config_health_tests.ts yazdığımda deno task test 19 yerine 16 test çalıştırdı. Deno
sadece _test.ts şeklinde dosyayı tanıyormuş. Ben yanlışlıkla tests.ts yazınca çalışmadı
düzeltmem gerekti.

5- return app önemi

-src/app.ts sonunda "return app;" satırını yanlışlıkla sildiğimde "Property 'request' does
not exist on type 'void'" diye 35 hata birden çıktı. return app; ifadesini geri ekleyince
hepsi sıfırlandı.

6- os error 32 hatası

-error: Uncaught (in promise) Error: Dosya başka bir işlem tarafından kullanıldığından bu
işlem dosyaya erişemiyor. (os error 32): remove
'C:\Users\HBEYZ_~1\AppData\Local\Temp\6a187bbd2fb6755e.db'

-db.client.close() sonrası Windows dosya kilidini hemen bırakmadığı için
Deno.remove(file).catch(() => {}) ekleyerek çözdüm, yapay zeka ile öğrendim.

## Bonuses claimed

### Bonus 1: Migrations with Drizzle Kit

Bonus 1'e kadar her yeni sütun eklediğimizde src/db.ts içine elle SQL yazıp eski tasks.db
dosyasını silmek zorunda kalıyorduk. Ama gerçek projelerde database'i silemeyiz. Bonus
1'de drizzle.config.ts eklendi ve drizzle/ altında iki migration dosyası üretildi
(0000__.sql ve 0001__.sql). ALTER TABLE ile yeni sütunu verileri silmeden ekleyebiliyoruz.
Drizzle Kit src/schema.ts dosyasına bakarak otomatik .sql migration dosyaları üretir.

### Bonus 2: Soft delete, restore and a transaction

-tasks tablosuna deletedAt eklendi. Bu sayede DELETE /api/tasks/:id yapınca görev veri
tabanından kalıcı olarak silinmez yani Soft Delete yaptık. POST /api/tasks/:id/restore
geri getirir, yani aslında görevin deleted_at değerini tekrar null yapıyor. Kullandığımız
sorgular isNull(tasks.deletedAt) filtresi kullanarak sadece silinmemiş görevleri
gösteriyor. -Kullanıcı kayıt olurken (POST /auth/register) hem users satırını hem de ilk
"Welcome!" görevini tek bir db.transaction(async (tx) => ...) içinde ekliyoruz. İkinci
ekleme hata verirse birincisi de otomatik geri alınıyor.

Test: tests/soft_delete_tx_test.ts

### Bonus 3: Joins and the N+1 problem

-"N+1 problem: Bir liste çekip (1 sorgu), sonra döngü içinde her öğe/durum için
veritabanına tekrar ayrı sorgu (N sorgu) atmaktır." Yani veri büyüdükçe veritabanına giden
sorgu sayısı da büyür ve sistem yavaşlar.

-Çözüm ise GROUP BY yapmaktır. GET /api/me/summary rotasında her durum (todo, in-progress,
done) için ayrı sorgu atmak yerine, SQL'in GROUP BY status komutuyla tek bir sorguda bütün
sayıları alıyoruz.

-tests/summary_test.ts içinde N+1 ile GROUP BY karşılaştırdık.

terminal N+1 naive summary sends 1+N queries while GROUP BY sends 1 query … Bonus 3 Naive
query count: 4 Bonus 3 GROUP BY query count: 1

N+1 sorguda görevi çekmek için 1 ve 3 ayrı durum için 3 sorgu yapıyoruz, bu da 4 sorgu
eder. GROUP BY ile sql sayesinde 1 sorguda select from gibi özellikleri kullanıp
hallediyoruz.

### Bonus 4: Indexes and EXPLAIN

-Index yoksa SQLite aradığı satırı bulmak için 20.000 satırın tamamını tek tek okur (SCAN
tasks). -idx_tasks_user_status index'ini (user_id, status) sütunlarına ekleyince SQLite
doğrudan ilgili satırlara gider (SEARCH tasks USING INDEX idx_tasks_user_status) ve sorgu
çok hızlanır. -Index okumayı çok hızlandırsa da diskte daha fazla ekstra bir yer kaplar ve
"INSERT/UPDATE/DELETE" kısmında yazma işini yavaşlatır.

---

-scripts/benchmark_index.ts ile 20 kullanıcı ve 20.000 görev üzerinde ölçülen gerçek
sonuçlar:

BEFORE index: SCAN tasks (10.778 ms avg)

AFTER index: SEARCH tasks USING INDEX idx_tasks_user_status (user_id=? AND status=?)
(8.148 ms avg)

Test: tests/index_test.ts.

### Bonus 5: Seed data

-Seed Data: yeni kurulmuş boş bir database'i deneme amacıyla sahte kullanıcı ve görevlerle
dolduran scripptir. Bunu tek bir "deno task seed" komutuyla yapar. -Idempotent yani tekrar
çalıştırılabilirdir. Bu yüzden aynı komutu 2 kere çalıştırırsak kullanıcı conflict
yaşanmasın diye onConflictDoNothing() kullanırız. Böylece userın görevi varsa tekrar
eklenmez. -Demo user girişi: alice@example.com / password123 -APP_ENV=production iken
çalışmıyor. Amaç: canlı database'e yanlışlıkla sahte veri eklenmemesi.

Terminal outputs:\
First-- Seed complete: { users: 2, tasksAdded: 20 } Second-- Seed complete: { users: 2,
tasksAdded: 0 }

Test: tests/seed_test.ts.

### Bonus 6: A connection pool (Postgres or SQLite)

-Option B seçtim. "write a small generic Pool<T> class" -Connection pool: her istekte yeni
database açıp kapatmak yerine baştan sabit sayıda bağlantı açıp havuzda tutuyoruz. İstek
gelince acquire() ile boş bir bağlantı ödünç alır, işi bitince finally içinde release()
ile havuza geri verir. Hepsi dolduysa sırada bekler ve hata vermez. -Havuz boyutunu 4
seçtim, orta ölçekli bir SQLite için aynı anda gelen birkaç istek için yeterli olur.
-SQLite, Postgres kadar kazanmaz. Çünkü Postgres ayrı bir sunucudur ve her yeni ağ
bağlantısı açmak pahalıdır, havuz olması da büyük hız kazandırır. SQLite ise tek bir yerel
dosyadır ve sadece 1 yazıcıya izin verir, havuzdan büyük bir performans kazanmaz.

Test: tests/pool_test.ts

### Bonus 7: JWT instead of sessions

-JWT avantajları: Eskiden session kullanırken her istekte database'deki sessions table'a
bakmamız gerekiyordu. JWT sayesinde userId ve role bilgisi imzalı token içinde taşınır ve
sunucu sadece imzayı kontrol eder. Her seferinde database'e sorgu atmaz ve çoklu sunucuda
kolayca çalışabilir. -JWT dezavantajları: Session varken bir user'ı sistemden atmak için
database'deki session satırını silmek yetiyordu. Fakat JWT'de database'de kayıt
tutmadığımız için tokenın 1 saatlik süresi dolmadan geri alma yani tek taraflı iptal etme
işlemi mümkün olmuyor.

Test: tests/jwt_test.ts

### Bonus 8: OpenAPI and a docs page

-Normal Hono yerine @hono/zod-openapi paketinden OpenAPIHono kullanarak tüm rotaları
src/openapi.ts içinde tanımlayabiliyoruz. Validation yaptığımız aynı Zod şemaları
(Credentials, TaskBody, ListQuery) otomatik olarak /openapi.json dokümanını da üretiyor.
Aynı zamanda gelen istekleri de kontrol ediyor.

-Tüm rotaların sadece başarılı (200/201) değil, hata yanıtlarını da (400, 401, 404,
409, 429) belgeledim ve /api/* rotalarına Bearer security scheme ekledim.

-/docs adresinde açılan Swagger UI sayfasında önce /auth/register ve /auth/login ile token
alıp sağ üstteki Authorize butonuna yapıştırarak korumalı /api/tasks rotalarını doğrudan
tarayıcıdan deneyebilmem gerekiyor. Bu kısımları yaparken yine yapay zeka kullandım ama bu
deneme kısmında onun yönlendirdiği şekliyle ulaşmam gereken tokena ulaşamadım.

Test: tests/openapi_test.ts.

### Bonus 9: Roles (RBAC)

-users tablosuna defualt "user" olan role sütunu ekledim. ADMIN_EMAIL ayarıyla eşleşen bir
e-posta kayıt olduğunda "admin" rolü alıyor. -requireRole("admin") middleware'i ile
korunan GET /api/admin/users rotasına sadece adminler erişebiliyor.

401 VS 403 -401 Unauthorized, user giriş yapmadığında veya tokenın olmadığı ya da geçersiz
olduğu(süresi dolduğu) durumlarda döner. -403 Forbidden, giriş yapmış normal bir user
adminlerin rotasını çağırdığında dönebilir. Yani kullanıcının kimliği biliniyor ama
yetkisi yok.

Test: tests/rbac_test.ts -tokensiz istek (401) -normal user (403) -admin user (200)

### Bonus 10: Logging and request ids

-src/app.ts içindeki app.use("*", ...) middleware'i ile sunucuya gelen her isteğe
crypto.randomUUID() üzerinden benzersiz bir requestId (yani takip numarası) üretildi.
x-request-id'ye yani cevabın başlığına ekledim ve aynı id'yi 404 ve 500 hata gövdelerine
de dahil ettim. Burada amacımız bir sorun olduğunda hangi istekten kaynaklandığını logdan
bulabilmek.

-Gerçek log örneği:
{"requestId":"4fcae6bb-7347-4ae1-aafb-df001ee827b2","method":"GET","path":"/health","status":200,"ms":0}

-Log yazdırma satırında JSON.stringfy içine body (şifre) ve authorizaiton (token)
kısımlarını eklemiyoruz.

Test: tests/tasks_test.ts

### Bonus 11: Health, readiness and configuration

-GET /healthz sadece uygulamanın açık olduğunu kontrol edip 200 { ok: true } döner. -GET
/readyz database'e SELECT 1 sorgusu atar, çalışıyorsa 200 { ready: true }, ulaşılamıyorsa
503 { ready: false } döner.

-src/config.ts: dağınık Deno.env.get(...) yerine, PORT, DATABASE_URL, JWT_SECRET ve
APP_ENV ayarlarını açılışta tek yerden Zod ile kontrol eder. Yanlış bir ayar varsa veya
production ortamında hala default dev-secret bırakılmışsa sunucuyu başlatmadan hata verir.

-.env.production , .env.test dosyalarını ekledim. Aynı zamanda deno.json dosyasına da
maddeler ekledim.

-Test: tests/config_health_test.ts

### Bonus 12: File upload

-Amaç görevlere resim eklemek. tasks tablosuna boş bırakılabilir bir attachment sütunu
ekledim. Resimler büyük dosya olduğu için database'e gömmek yerine uploads/ klasörüne
(.gitignore içinde) kaydedip databasede sadece dosya adını tuttum. Resimleri database'e
gömsek sorguları yavaşlatırdı.

-Güvenlik için 3 kontrol yapıyoruz: dosya yoksa 400, 1 MB'tan büyükse 413, png veya jpeg
değilse 415 döner. Güvenlik için kullanıcının dosya adını değil crypto.randomUUID() ile
üretilen rastgele adı kullanıyorum.

Test: tests/upload_test.ts

### Bonus 13: WebSocket live updates

-/ws?token=... adresine bağlanırken önce kullanıcının token'ı kontrol edilir; geçersizse
401 döner ve bağlantı açılmaz. Tarayıcı WebSocket'te başlık (header) yollayamadığı için
token adresin sonuna (?token=...) eklenir.

-Normal HTTP'de sunucu sadece soru sorunca cevap verirken WebSocket (ws://) ile sunucu
istediği an tarayıcıya haber gönderebilir.

-Sunucu hangi kullanıcının hangi sekmelerinin açık olduğunu ayrı ayrı tutar; bir görev
eklendiğinde, güncellendiğinde veya silindiğinde sadece o kullanıcının açık sekmelerine
haber gönderir.

-İki sekme gözlemim: ui/ arayüzünü iki farklı tarayıcı sekmesinde aynı hesapla açtım. 1.
sekmede yeni görev ekleyip durumunu değiştirdiğimde, 2. sekmede sayfayı yenilemeden anında
güncellendi. Bunu bizzat denedim.

-Testler: tests/ws_test.ts

### Bonus 14: A background job with Deno.cron

-src/jobs.ts içine purgeOldDone(db, 30) fonksiyonunu yazdım. Sadece durumu "done" olan ve
30 günden eski görevleri siler, tekrar çalıştırıldığında 0 silerek zarar vermez
(idempotent özelliği).

-src/main.ts içinde Deno.cron("purge old done tasks", "0 3 * * *", ...) ile her gece saat
03:00'te çalışacak şekilde zamanladım ve deno.json görevlerine --unstable-cron ekledim.

-Çalıştığını test etmek için zamanlamayı kısa süreliğine "* * * * *" (her dakika) yaptım.
deno task dev ile çalıştırdığımda yaklaşık 30 saniyede konsolda
{"job":"purge","removed":0} şeklinde bir log çıktı.

-Test: tests/jobs_test.ts.

### Bonus 15: Rate limit on login

-POST /auth/login içine e-posta bazlı bir Map sayacı ekledik. 1 dakika içinde 5 kez yanlış
şifre girilirse 6. denemede şifre doğru olsa bile "429 Too Many Requests" ve kaç saniye
beklemesi gerektiğini söyleyen Retry-After başlığı döner. Eğer başarılı girerse sayaç
sıfırlanır.

-Sayaç RAM'de (Map) tutulduğu için uygulama birden fazla sunucuda çalışıyorsa her
sunucunun sayacı ayrı kalır. Limit e-posta başına olduğu için bir saldırgan çok sayıda
farklı e-postaya birer kere yaygın şifre denerse bu limite yakalanmaz.

-Test: tests/auth_test.ts.

### Bonus 16: A cache with Deno KV

-GET /api/tasks/:id sonucunu Deno.openKv() ile 60 saniye (expireIn: 60_000) önbelleğe
aldık. İlk istek databaseden okur, ikinci istek direkt KV'den döner ve veritabanına tekrar
gitmez.

-Cache anahtarını ["task", userId, id] şeklinde kullanıcı id'siyle birlikte tuttuk. Amaç:
bir kullanıcı başkasının önbelleğe alınmış görevini göremesin.

-Görev PUT ile güncellenirse veya DELETE ile silinirse kv.delete(key) çağırarak eski kaydı
temizliyoruz.

-Test (tests/cache_test.ts)

### Bonus 18: Continuous integration

-.github/workflows/ci.yml dosyasını ekledim. GitHub'a her push veya pull_request
geldiğinde Ubuntu ortamında otomatik olarak deno fmt --check, deno lint, deno task check
ve deno task test çalışıyor.

-Çalıştığını kanıtlamak için ayrı bir ci-fail-demo branch'inde tests/health_test.ts içinde
beklenen kodu 200 yerine 500 yapıp red run gördüm, sonra tekrar 200 yapıp düzelterek main
dalına döndüm.

-Green run: https://github.com/halimebeyza/assigment5_mis233/actions/runs/46189134845

-Red run: https://github.com/halimebeyza/assigment5_mis233/actions/runs/46189451344

### Bonus 19: Deploy

-Deno Deploy yeni kayıt almadığı için projeyi "Render.com" üzerinde kendi `Dockerfile` ve
`.dockerignore` dosyalarımla canlıya aldım.

-Render'da GitHub repomu (`assignment5_mis233`) Docker Web Service olarak bağladım;
`APP_ENV=production`, güçlü bir `JWT_SECRET` ve `DATABASE_URL=file:/data/tasks.db` ortam
değişkenlerini Render panelinden girdim (hiçbir gizli anahtar Git'e eklenmedi).

-Canlı URL: https://assigment5-mis233.onrender.com -Health:
https://assigment5-mis233.onrender.com/health -Docs:
https://assigment5-mis233.onrender.com/docs

```powershell
curl.exe -s https://assigment5-mis233.onrender.com/health
# {"ok":true}

'{"email":"live@example.com","password":"secret123"}' | curl.exe -s -X POST https://assigment5-mis233.onrender.com/auth/register -H "content-type: application/json" --data-binary "@-"
# {"id":1,"email":"live@example.com"}

'{"email":"live@example.com","password":"secret123"}' | curl.exe -s -X POST https://assigment5-mis233.onrender.com/auth/login -H "content-type: application/json" --data-binary "@-"
# {"token":"eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoidXNlciIsInN1YiI6IjEiLCJleHAiOjE3OTY1Nzg1MzV9.-c5bEOziX8yGzSx1DsYfKNf0ATMhO2pRdadEl8Z_VVk"}
```

### Bonus 20: Git repository

-GitHub Repository: https://github.com/halimebeyza/assigment5_mis233

-.gitignore dosyası .env, *.db, *.db-wal, *.db-shm, node_modules ve uploads/ klasörünü
hariç tutar; proje sadece Deno kurulu bir bilgisayarda git clone ve deno task test ile
doğrudan çalışır.

-Projeyi neredeyse bir haftadır yapıyorum, yapay zeka yönlendirmeleri ile 25 commit attım.

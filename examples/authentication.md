# Autentikasi dan sesi

Gunakan session-backed guard untuk mengelola identitas pengguna. Rotasi session
ID saat login dan invalidasi saat logout. Terapkan rate limiting pada endpoint
login dan jangan mengungkap apakah email atau password yang salah.

Starter resmi menyediakan contoh alur login, CSRF, session, dan password hashing.
Lihat `starters/default-app/app` untuk implementasi yang dapat dijalankan.

# Quoravel Academy — LMS Starter

Starter full-stack untuk membangun learning management system (LMS) dengan Quoravel.

## Fitur yang benar-benar tersedia
- Katalog kursus publik dan halaman detail kursus.
- Role admin, instructor, dan learner.
- Instruktur membuat kursus, menambahkan materi, dan memublikasikan kursus setelah memiliki materi.
- Learner mendaftar kursus; pendaftaran memiliki unique constraint per learner/kursus.
- Materi hanya dapat dibuka oleh learner terdaftar atau pemilik kursus/admin.
- Pelacakan penyelesaian materi dengan unique constraint per learner/materi.
- Bootstrap admin production wajib memakai `BOOTSTRAP_ADMIN_EMAIL` dan `BOOTSTRAP_ADMIN_PASSWORD` (minimal 12 karakter).
- Demo users dan course hanya dibuat pada environment non-production.

## Menjalankan
```bash
npm install
npx quora migrate
npx quora dev
```

Akun development: `admin@quoravel.dev`, `instructor@quoravel.dev`, dan `learner@quoravel.dev`; password masing-masing `password`. Jangan gunakan akun demo pada production.

## Batasan yang belum tersedia
Payment gateway, video hosting, sertifikat, kuis/ujian, notifikasi, analitik pembelajaran, dan integrasi pihak ketiga belum diimplementasikan. LMS ini adalah fondasi fungsional, bukan platform kursus komersial lengkap.

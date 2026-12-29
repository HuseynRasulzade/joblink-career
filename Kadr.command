#!/bin/bash
# Mac: iki dəfə klikləyin (ilk dəfə: sağ klik → Open). Kadr http://localhost:3480 ünvanında açılır.
cd "$(dirname "$0")"
export NEXT_PUBLIC_KADR_APP=1 PORT=3480
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js tapılmadı. https://nodejs.org saytından LTS versiyasını qurun, sonra bu faylı yenidən açın."
  open "https://nodejs.org"
  read -n 1 -s -r -p "Çıxmaq üçün istənilən düyməni basın..."
  exit 1
fi
echo "Kadr başladılır. Bu pəncərəni BAĞLAMAYIN. İlk dəfə bir neçə dəqiqə çəkə bilər."
node local/run.mjs
read -n 1 -s -r -p "Sayt dayandı. Bağlamaq üçün istənilən düyməni basın..."

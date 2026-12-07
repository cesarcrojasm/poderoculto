# Scripts de mantenimiento de imágenes

Scripts de un solo uso (pero reutilizables) para administrar las fotos de
dijes, piedras y bolas metálicas que se usan en "Diseña tu manilla". No se
ejecutan como parte del build ni del CI; son herramientas manuales para
cuando se agregan o corrigen productos.

## Requisitos

- Python 3.13 (los paquetes `rembg`/`onnxruntime` todavía no soportan 3.15).
  Se recomienda una venv dedicada, por ejemplo:
  ```
  python -m venv .venv-rembg
  .venv-rembg\Scripts\pip install rembg onnxruntime opencv-python-headless Pillow numpy
  ```
- `frontend/.env.local` con `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`.
- Para los scripts que escriben en la base de datos (`replace_charm_images.py`,
  `upload_transparent_images.py`), además se necesitan las variables de
  entorno `SUPABASE_ADMIN_EMAIL` / `SUPABASE_ADMIN_PASSWORD` con credenciales
  de una cuenta admin. **No hay valores por defecto**: estas credenciales no
  deben quedar hardcodeadas ni comprometidas al repo.

## Flujo típico para quitar el fondo de productos nuevos

1. **`remove_backgrounds.py`** — descarga la foto actual (`imagen_url`) de
   cada fila en `dijes` / `tipos_piedra` / `bolas_metal`, le quita el fondo
   con `rembg`, recorta y redimensiona (máx. 800px), y guarda los PNG con
   transparencia real en `images/sin-fondo/{dijes,piedras,bolas}/`, junto
   con un `manifest.json` por carpeta (`row_id -> {nombre, file, old_url}`).
   ```
   .venv-rembg\Scripts\python.exe scripts\remove_backgrounds.py
   .venv-rembg\Scripts\python.exe scripts\remove_backgrounds.py --only dijes
   ```
2. **`preview_transparent.py`** — compone cada PNG generado sobre un fondo
   rosa fuerte (para detectar halos o residuos de fondo) y guarda las vistas
   previas en una carpeta temporal del sistema. Útil para revisar antes de
   subir.
   ```
   python scripts\preview_transparent.py
   ```
3. **`upload_transparent_images.py`** — sube cada PNG transparente a Supabase
   Storage, actualiza `imagen_url` de la fila correspondiente (usando el
   `manifest.json`, no el nombre de archivo, para no confundirse con ids
   antiguos que no son UUID como `cruz` o `cuarzo-rosa`), y borra el objeto
   anterior en Storage.
   ```
   python scripts\upload_transparent_images.py --dry-run
   python scripts\upload_transparent_images.py
   ```

## Otros scripts

- **`replace_charm_images.py`** — script anterior (ya ejecutado) que subió
  versiones con fondo blanco de los dijes antes de pasar al enfoque de
  transparencia real. Se conserva como referencia del mismo patrón de
  autenticación/subida.

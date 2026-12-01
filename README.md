# ChefMenu Irlanda 🍀

Aplicación móvil (**React Native + Expo** para Android, iOS y Web) + backend **FastAPI** para planificar dietas personalizadas con precios de supermercados de Irlanda (**Tesco Ireland, Dunnes Stores, SuperValu, Aldi Ireland y Lidl Ireland**), comparador de cesta multi-supermercado y lista de la compra exacta por pasillos con medidas y envases reales.

## Características principales

- **Cuestionario personalizado en 4 pasos**:
  1. Número de personas (1–12), objetivo nutricional (`Ahorro`, `Equilibrada`, `Perder peso`, `Ganar músculo`) y comidas al día (3 o 4 con snacks).
  2. **8 tipos de dieta**: Omnívora, Mediterránea, Vegetariana, Vegana, Alta en proteína, Keto, Sin gluten y Sin lactosa.
  3. **Exclusión estricta de alimentos que no te gustan y alergias** + selección de básicos que ya tienes en la despensa.
  4. **Presupuesto semanal o mensual (€)** y supermercado preferido (o selección automática del más barato).
- **Motor híbrido de precios en Irlanda**:
  - 72 ingredientes canónicos × 5 supermercados irlandeses (**360 productos** con marcas reales de Irlanda, envases exactos en `g`/`ml`/`ud` y precio unitario `€/kg`, `€/L`, `€/ud`).
  - Conectores HTTP en vivo con degradación segura + caché SQLite (`backend/data/prices_cache.db`, TTL 6h).
  - Adaptador listo para conectar **BasketWatch Ireland / Apify** desde la pantalla de Ajustes.
- **Optimizador de dietas y aprovechamiento**:
  - **79 recetas en español** con macros, tiempos de preparación, cantidades escaladas por personas y pasos detallados.
  - Planes semanales (7 días) y mensuales (28 días / 4 semanas), reutilización de envases completos entre recetas, botón **"Cambiar plato"** y potenciador opcional con **Gemini / OpenAI**.
- **Comparador de cesta Irlanda**:
  - Compara el coste exacto de todo tu menú entre **Aldi, Lidl, Tesco, Dunnes Stores y SuperValu**, muestra el ahorro frente al más caro, consejos de fidelización (Tesco Clubcard, vales Dunnes €10 en €50, Aldi Super 6, Lidl Plus, SuperValu Real Rewards) y permite cambiar toda tu lista de la compra con un toque.
- **Lista de la compra inteligente por pasillos**:
  - Muestra la **medida exacta para las recetas** (ej. `600 g`) y el **envase real del supermercado** (ej. `1 × 750 g`), sobras estimadas, recetas donde se usa, botón **"Ya lo tengo"** con recálculo en vivo y copia directa para WhatsApp/Notas.

## Estructura del proyecto

```text
ChefMenu/
├── backend/
│   ├── main.py                     # Servidor FastAPI (puerto 8000)
│   ├── requirements.txt
│   ├── app/
│   │   ├── schemas.py              # Modelos Pydantic compartidos
│   │   ├── catalog_ids.py          # 72 ingredientes canónicos + alérgenos
│   │   ├── api/routes.py           # Endpoints REST /api/v1
│   │   ├── prices/                 # Catálogo IE, conectores en vivo, Apify/BasketWatch, caché SQLite
│   │   └── planner/                # 79 recetas, optimizador, lista de compra, comparador, IA opcional
│   └── tests/                      # 35 tests pytest
├── mobile/
│   ├── App.tsx                     # App React Native + Expo (Android, iOS y Web)
│   └── src/
│       ├── screens/                # Onboarding, Mi Dieta, Comparador, Lista, Precios y Ajustes
│       ├── components/             # BottomTabBar, StoreBadge, RecipeModal, MacroPill, etc.
│       ├── services/api.ts         # Cliente tipado + AsyncStorage
│       └── types/api.ts
├── docs/api-contract.md            # Contrato REST completo
└── start-dev.ps1                   # Arranque rápido en Windows
```

## Cómo ejecutar en local (Windows)

### Opción rápida (todo a la vez)
```powershell
.\start-dev.ps1
```

### Paso a paso

1. **Arrancar el backend FastAPI**:
```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```
Documentación interactiva Swagger disponible en `http://localhost:8000/docs`.

2. **Arrancar la app móvil (Expo)**:
```powershell
cd mobile
npx expo start
```
- Pulsa **`w`** para abrir en navegador web (`http://localhost:8081`).
- Escanea el código QR con **Expo Go** en Android/iOS (en Ajustes de la app cambia la URL del backend a `http://<TU_IP_LOCAL>:8000`).

## Tests

```powershell
# Backend (35 tests)
cd backend
.\.venv\Scripts\python.exe -m pytest -v

# Mobile (TypeScript + Web bundle)
cd mobile
npx tsc --noEmit
npx expo export --platform web
```

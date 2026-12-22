// Legt den Barcode-Leser neben die App, damit das Scannen ohne fremde Server und ohne Netz klappt.
import { copyFileSync } from "node:fs";
copyFileSync("node_modules/zxing-wasm/dist/reader/zxing_reader.wasm", "public/zxing_reader.wasm");

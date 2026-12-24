import type { Product } from "@/api/products";
import { routeForScan as routeForScanPackage } from "@kiorly/barcode/router";

/**
 * Pure router for the universal scanner (unit-tested). Returns null when no connected product can handle the code.
 * The classifier and the route table live in `@kiorly/barcode` (KUXF adoption, W381); this keeps the app's call shape.
 */
export const routeForScan = (raw: string, products: Product[]): string | null => routeForScanPackage(raw, products);

import { createTemplateRegistry, type TemplateRegistry } from "./registry";
import { shelfLabelTemplate } from "./shelf-label";
import { paymentReceiptTemplate, queueTicketTemplate } from "./thermal";

export { createTemplateRegistry, type TemplateRegistry } from "./registry";
export { queueTicketTemplate, paymentReceiptTemplate, type QueueTicketData, type PaymentReceiptData } from "./thermal";
export { shelfLabelTemplate, type ShelfLabelData } from "./shelf-label";
export { LABELS } from "./labels";

/** A registry with the built-in templates. Products add their own with register(). */
export const createDefaultTemplates = (): TemplateRegistry => createTemplateRegistry([queueTicketTemplate, paymentReceiptTemplate, shelfLabelTemplate]);

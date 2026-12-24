import { useEffect, useRef, useState } from "react";
import { Linking, Platform, Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Badge, Banner, Button, Card, Checkbox, Field, Row, Sheet, T, useToast } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { KV } from "@/components/kit";
import { useRead } from "@/hooks/useRead";
import { api, upload } from "@/api/client";
import { ApiError } from "@/api/errors";
import { mutate } from "@/offline/mutate";
import { uid } from "@/offline/queue";
import { useOnline } from "@/offline/network";
import { haptic } from "@/lib/haptics";
import { useTheme } from "@/theme";
import { getPosition } from "@/modules/clinic/location";
import { activePlans, physioNoteBody, physioNoteReady, type PhysioNote, type PhysioPlanRow, FIELD_VITALS, canQueue, hiddenBy, recordPrecondition, emergencyNumber, fieldErrorKey, noteReady, parseVitals, recordSigned, vitalsBody, type FieldVisit, type FieldVital, type VisitRecord } from "@/modules/field/logic";
import { intlTag } from "@/i18n/lang/languages";
import { CLINICAL_ORIGINAL_PICTURE_OPTIONS } from "./clinicalCapture";

export interface CardCtx { v: FieldVisit; email: string; offlineOn: boolean; onProgress: (p: Partial<{ vitals: boolean; recorded: boolean; signed: boolean }>) => void }
const useErr = () => { const { t } = useTranslation(); return (e: unknown) => { const a = e as ApiError; const k = fieldErrorKey(a); return k === "common.failed" && a?.message ? a.message : t(k); }; };

// ------------------------------------------------------------------------------------------------ vitals (queueable when clinic.field_offline is on)
export function VitalsCard({ v, email, offlineOn, onProgress }: CardCtx) {
  const { t } = useTranslation(); const toast = useToast(); const err = useErr(); const qc = useQueryClient();
  const [vals, setVals] = useState<Partial<Record<FieldVital, string>>>({}); const [bad, setBad] = useState<FieldVital[]>([]); const [busy, setBusy] = useState(false);
  const save = async () => {
    const p = parseVitals(vals); if (!p.ok) { setBad(p.bad); return; } setBad([]); setBusy(true);
    try {
      const r = await mutate("clinic", "POST", `/nurse/patients/${v.patient.id}/vitals`, vitalsBody(p.body, v.appointmentId, new Date().toISOString()), { label: `${t("wcStaff.field.vitals")} · ${v.patient.name}`, owner: email, queueable: canQueue("vitals", offlineOn), clinical: true, idempotencyKey: `kw-vitals-${v.appointmentId}-${uid()}` });
      haptic.success(); toast.show(r.queued ? t("wcStaff.field.queued") : t("wcStaff.field.vitalsSaved"), r.queued ? "info" : "success"); setVals({}); onProgress({ vitals: true });
      if (!r.queued) void qc.invalidateQueries({ queryKey: ["clinic"] });
    } catch (e) { haptic.error(); toast.show(err(e), "error"); } finally { setBusy(false); }
  };
  return <Card style={{ gap: 8 }} testID="field-vitals">
    <T weight="semibold">{t("wcStaff.field.vitals")}</T>
    <Row style={{ flexWrap: "wrap" }}>{FIELD_VITALS.map((k) => <View key={k} style={{ width: "47%" }}><Field label={t(`wcStaff.field.vital.${k}`)} value={vals[k] ?? ""} onChangeText={(x) => setVals((o) => ({ ...o, [k]: x }))} keyboardType="decimal-pad" testID={`vital-${k}`} accessibilityLabel={t(`wcStaff.field.vital.${k}`)} /></View>)}</Row>
    {bad.length ? <Banner tone="danger" body={t("wcStaff.field.vitalsBad", { list: bad.map((b) => t(`wcStaff.field.vital.${b}`)).join("، ") })} testID="vitals-bad" /> : null}
    <T variant="caption" muted>{t("wcStaff.field.vitalsHint")}</T>
    <Button title={t("wcStaff.field.saveVitals")} onPress={save} loading={busy} testID="vitals-save" />
  </Card>;
}

// ------------------------------------------------------------------------------------------------ visit record and sign-off (both queueable, sign chained after the note)
export function RecordCard({ v, email, offlineOn, onProgress }: CardCtx) {
  const { t } = useTranslation(); const toast = useToast(); const err = useErr(); const online = useOnline();
  const rec = useRead<VisitRecord>("clinic", `/nurse/visits/${v.appointmentId}/record`, { enabled: online });
  const [note, setNote] = useState(""); const [busy, setBusy] = useState<"save" | "sign" | null>(null); const [confirm, setConfirm] = useState(false);
  useEffect(() => { if (rec.data?.assessment && !note) setNote(rec.data.assessment); }, [rec.data?.assessment]); // eslint-disable-line react-hooks/exhaustive-deps
  const signed = recordSigned(rec.data);
  const pre = recordPrecondition(v.appointmentId, rec.data);
  const saveNote = async (): Promise<{ queued: boolean; opId?: string } | null> => {
    const r = await mutate("clinic", "PUT", `/nurse/visits/${v.appointmentId}/record`, { assessment: note.trim(), ...(rec.data?.rev !== undefined ? { expectedRev: rec.data.rev } : {}), recordedAt: new Date().toISOString() }, { label: `${t("wcStaff.field.note")} · ${v.patient.name}`, owner: email, queueable: canQueue("note", offlineOn), clinical: true, precondition: pre, idempotencyKey: `kw-note-${v.appointmentId}-${uid()}` });
    onProgress({ recorded: true });
    return r.queued ? { queued: true, opId: r.opId } : { queued: false };
  };
  const save = async () => { if (!noteReady(note)) return; setBusy("save"); try { const r = await saveNote(); toast.show(r?.queued ? t("wcStaff.field.queued") : t("common.saved"), r?.queued ? "info" : "success"); if (!r?.queued) void rec.refetch(); } catch (e) { toast.show(err(e), "error"); } finally { setBusy(null); } };
  const sign = async () => {
    if (!noteReady(note)) return; setBusy("sign"); setConfirm(false);
    try {
      const s = await saveNote();
      // online: sign the revision we just wrote; queued: the sign-off waits for the note (chained), whose precondition guards the version
      const fresh = s?.queued ? null : (await rec.refetch()).data;
      const r = await mutate("clinic", "POST", `/nurse/visits/${v.appointmentId}/record/sign`, { ...(fresh?.rev !== undefined ? { expectedRev: fresh.rev } : {}), signedAt: new Date().toISOString() }, { label: `${t("wcStaff.field.sign")} · ${v.patient.name}`, owner: email, queueable: canQueue("sign", offlineOn), clinical: true, after: s?.queued ? s.opId : undefined, idempotencyKey: `kw-sign-${v.appointmentId}-${uid()}` });
      haptic.success(); onProgress({ signed: true }); toast.show(r.queued ? t("wcStaff.field.signQueued") : t("wcStaff.field.signed"), r.queued ? "info" : "success"); if (!r.queued) void rec.refetch();
    } catch (e) { haptic.error(); toast.show(err(e), "error"); } finally { setBusy(null); }
  };
  return <Card style={{ gap: 8 }} testID="field-record">
    <Row style={{ justifyContent: "space-between" }}><T weight="semibold">{t("wcStaff.field.note")}</T>{signed ? <Badge tone="success" label={t("wcStaff.field.signedBadge")} testID="record-signed" /> : null}</Row>
    {signed ? <T testID="record-text">{rec.data?.assessment}</T> : <>
      <Field label={t("wcStaff.field.noteLabel")} value={note} onChangeText={setNote} multiline style={{ minHeight: 110 }} testID="record-note" />
      {!online && !offlineOn ? <Banner tone="warning" body={t("wcStaff.field.onlineOnly")} /> : null}
      <Row><Button small variant="secondary" title={t("common.save")} onPress={save} loading={busy === "save"} disabled={!noteReady(note)} testID="record-save" /><Button small title={t("wcStaff.field.sign")} onPress={() => setConfirm(true)} disabled={!noteReady(note)} loading={busy === "sign"} testID="record-sign" /></Row>
    </>}
    <Sheet visible={confirm} onClose={() => setConfirm(false)} title={t("wcStaff.field.signTitle")} testID="sign-confirm" footer={<Row><Button variant="secondary" title={t("common.cancel")} onPress={() => setConfirm(false)} /><Button title={t("wcStaff.field.sign")} onPress={sign} testID="sign-ok" /></Row>}>
      <T>{t(online ? "wcStaff.field.signBody" : "wcStaff.field.signBodyOffline")}</T>
    </Sheet>
  </Card>;
}

// ------------------------------------------------------------------------------------------------ photos (online only, never kept on the phone)
export function PhotoCard({ v }: CardCtx) {
  const { t } = useTranslation(); const toast = useToast(); const err = useErr(); const online = useOnline();
  const [perm, ask] = useCameraPermissions(); const [open, setOpen] = useState(false); const [kind, setKind] = useState<"WOUND" | "OTHER">("WOUND"); const [consent, setConsent] = useState(false); const [busy, setBusy] = useState(false);
  const cam = useRef<CameraView | null>(null);
  const list = useRead<{ items?: { id: string; kind: string; takenAt: string }[] }>("clinic", `/nurse/visits/${v.appointmentId}/photos`, { enabled: online });
  const unavailable = hiddenBy(list.error as ApiError | null);
  if (unavailable || (online && list.isLoading)) return null; // not offered here (or not loaded yet): never flash a card that then disappears
  const shoot = async () => {
    if (!cam.current) return; setBusy(true);
    try {
      const pic = await cam.current.takePictureAsync({ ...CLINICAL_ORIGINAL_PICTURE_OPTIONS }); // original fidelity: no lossy capture, no processing pass (finding F-1)
      if (!pic?.uri) return;
      const form = new FormData();
      if (Platform.OS === "web") { const blob = await (await fetch(pic.uri)).blob(); form.append("file", blob, "visit.jpg"); }
      else form.append("file", { uri: pic.uri, name: "visit.jpg", type: "image/jpeg" } as unknown as Blob);
      form.append("kind", kind); form.append("consent", "true");
      await upload("clinic", `/nurse/visits/${v.appointmentId}/photos`, form, { idempotencyKey: `kw-photo-${uid()}` });
      haptic.success(); toast.show(t("wcStaff.field.photoSaved"), "success"); setOpen(false); setConsent(false); void list.refetch();
    } catch (e) { haptic.error(); toast.show(err(e), "error"); } finally { setBusy(false); }
  };
  const n = list.data?.items?.length ?? 0;
  return <Card style={{ gap: 8 }} testID="field-photos">
    <Row style={{ justifyContent: "space-between" }}><T weight="semibold">{t("wcStaff.field.photos")}</T><Badge tone="muted" label={String(n)} /></Row>
    <T variant="caption" muted>{t("wcStaff.field.photosHint")}</T>
    <Button small variant="secondary" icon="image" title={t("wcStaff.field.takePhoto")} disabled={!online} onPress={async () => { if (!perm?.granted) { const r = await ask(); if (!r.granted) return; } setOpen(true); }} testID="photo-open" />
    <Sheet visible={open} onClose={() => setOpen(false)} title={t("wcStaff.field.takePhoto")} testID="photo-sheet" footer={<Button title={t("wcStaff.field.capture")} onPress={shoot} loading={busy} disabled={!consent} testID="photo-capture" />}>
      <View style={{ gap: 8 }}>
        <Row><Button small variant={kind === "WOUND" ? "primary" : "secondary"} title={t("wcStaff.field.kindWound")} onPress={() => setKind("WOUND")} /><Button small variant={kind === "OTHER" ? "primary" : "secondary"} title={t("wcStaff.field.kindOther")} onPress={() => setKind("OTHER")} /></Row>
        <Checkbox checked={consent} onChange={setConsent} label={t("wcStaff.field.photoConsent")} testID="photo-consent" />
        {open ? <View style={{ height: 260, borderRadius: 12, overflow: "hidden" }}><CameraView ref={cam} style={{ flex: 1 }} facing="back" /></View> : null}
      </View>
    </Sheet>
  </Card>;
}

// ------------------------------------------------------------------------------------------------ family update (nurse.family_updates; only consented contacts; online)
export function FamilyCard({ v }: CardCtx) {
  const { t } = useTranslation(); const toast = useToast(); const err = useErr(); const online = useOnline(); const [busy, setBusy] = useState(false);
  const c = useRead<{ items?: { id: string; name: string; relation?: string; consentGranted?: boolean }[] } | { id: string; name: string; relation?: string; consentGranted?: boolean }[]>("clinic", `/nurse/patients/${v.patient.id}/family-contacts`, { enabled: online });
  const list = (Array.isArray(c.data) ? c.data : c.data?.items) ?? []; const ok = list.filter((x) => x.consentGranted);
  if (hiddenBy(c.error as ApiError | null) || c.isLoading) return null;
  return <Card style={{ gap: 8 }} testID="field-family">
    <T weight="semibold">{t("wcStaff.field.family")}</T>
    <T variant="small" muted>{ok.length ? t("wcStaff.field.familyTo", { names: ok.map((x) => x.name).join("، ") }) : t("wcStaff.field.familyNone")}</T>
    <Button small variant="secondary" icon="share" title={t("wcStaff.field.sendFamily")} disabled={!online || !ok.length} loading={busy} testID="family-send"
      onPress={async () => { setBusy(true); try { await api.post("clinic", `/nurse/visits/${v.appointmentId}/family-update`, {}); haptic.success(); toast.show(t("wcStaff.field.familySent"), "success"); } catch (e) { toast.show(err(e), "error"); } finally { setBusy(false); } }} />
  </Card>;
}

// ------------------------------------------------------------------------------------------------ home exercise programme share (pack_physio, clinic.physio_hep_app; online)
export function HepCard({ v }: CardCtx) {
  const { t } = useTranslation(); const toast = useToast(); const err = useErr(); const online = useOnline(); const [busy, setBusy] = useState<string | null>(null);
  const plans = useRead<{ id: string; status: string; hasHomeProgramme?: boolean }[] | { items?: { id: string; status: string; hasHomeProgramme?: boolean }[] }>("clinic", `/clinical/physio/patients/${v.patient.id}/plans`, { enabled: online });
  if (hiddenBy(plans.error as ApiError | null) || plans.isLoading) return null;
  const list = ((Array.isArray(plans.data) ? plans.data : plans.data?.items) ?? []).filter((p) => p.status !== "DISCHARGED");
  if (!list.length) return null;
  return <Card style={{ gap: 8 }} testID="field-hep">
    <T weight="semibold">{t("wcStaff.field.hep")}</T>
    {list.map((p) => <Row key={p.id} style={{ justifyContent: "space-between" }}>
      <T variant="small" style={{ flex: 1 }}>{p.hasHomeProgramme ? t("wcStaff.field.hepReady") : t("wcStaff.field.hepMissing")}</T>
      <Button small variant="secondary" icon="share" title={t("wcStaff.field.hepShare")} disabled={!online || !p.hasHomeProgramme} loading={busy === p.id} testID={`hep-share-${p.id}`}
        onPress={async () => { setBusy(p.id); try { await api.post("clinic", `/clinical/physio/plans/${p.id}/home-programme/share`, {}); haptic.success(); toast.show(t("wcStaff.field.hepShared"), "success"); } catch (e) { toast.show(err(e), "error"); } finally { setBusy(null); } }} />
    </Row>)}
  </Card>;
}

// ------------------------------------------------------------------------------------------------ physio progress note (pack_physio; online: each note uses a planned session)
export function PhysioNoteCard({ v, onProgress }: CardCtx) {
  const { t } = useTranslation(); const toast = useToast(); const err = useErr(); const online = useOnline();
  const plans = useRead<PhysioPlanRow[] | { items?: PhysioPlanRow[] }>("clinic", `/clinical/physio/patients/${v.patient.id}/plans`, { enabled: online });
  const [n, setN] = useState<PhysioNote>({ subjective: "", intervention: "", response: "", nextPlan: "" }); const [busy, setBusy] = useState(false); const [overCap, setOverCap] = useState(false); const [done, setDone] = useState<{ remaining: number } | null>(null);
  if (hiddenBy(plans.error as ApiError | null) || plans.isLoading) return null;
  const plan = activePlans(plans.data)[0];
  if (!plan) return null;
  const save = async (ack: boolean) => {
    if (!physioNoteReady(n)) return; setBusy(true);
    try { const r = await api.post<{ sessionsRemaining: number }>("clinic", `/clinical/physio/plans/${plan.id}/progress-notes`, physioNoteBody(n, v.appointmentId, ack)); haptic.success(); setOverCap(false); setDone({ remaining: r?.sessionsRemaining ?? 0 }); onProgress({ recorded: true, signed: true }); toast.show(t("wcStaff.field.physioSaved"), "success"); }
    catch (e) { const a = e as ApiError; if (a?.code === "AUTHORISED_SESSIONS_EXCEEDED" || a?.details?.code === "AUTHORISED_SESSIONS_EXCEEDED") setOverCap(true); else toast.show(err(e), "error"); }
    finally { setBusy(false); }
  };
  const set = (k: keyof PhysioNote) => (x: string) => setN((o) => ({ ...o, [k]: x }));
  return <Card style={{ gap: 8 }} testID="field-physio-note">
    <T weight="semibold">{t("wcStaff.field.physioNote")}</T>
    {done ? <Banner tone="success" body={t("wcStaff.field.physioRemaining", { count: done.remaining })} testID="physio-done" /> : <>
      <Field label={t("wcStaff.field.physio.subjective")} value={n.subjective} onChangeText={set("subjective")} multiline testID="physio-subjective" />
      <Field label={t("wcStaff.field.physio.intervention")} value={n.intervention} onChangeText={set("intervention")} multiline testID="physio-intervention" />
      <Field label={t("wcStaff.field.physio.response")} value={n.response} onChangeText={set("response")} multiline testID="physio-response" />
      <Field label={t("wcStaff.field.physio.nextPlan")} value={n.nextPlan} onChangeText={set("nextPlan")} testID="physio-next" />
      {!online ? <Banner tone="warning" body={t("wcStaff.field.physioOnline")} /> : null}
      {overCap ? <Banner tone="warning" body={t("wcStaff.field.overCap")} testID="physio-overcap"><Button small title={t("wcStaff.field.overCapContinue")} onPress={() => void save(true)} loading={busy} testID="physio-ack" /></Banner> : null}
      <Button title={t("wcStaff.field.physioSave")} onPress={() => void save(false)} loading={busy} disabled={!online || !physioNoteReady(n)} testID="physio-save" />
    </>}
  </Card>;
}

// ------------------------------------------------------------------------------------------------ SOS: press and hold; offline offers the emergency number
export function SosButton({ v, marketCode }: { v: FieldVisit; marketCode?: string | null }) {
  const { t } = useTranslation(); const { colors } = useTheme(); const toast = useToast(); const online = useOnline();
  const [pct, setPct] = useState(0); const timer = useRef<ReturnType<typeof setInterval> | null>(null); const [sent, setSent] = useState(false);
  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);
  const fire = async () => {
    try {
      const pos = (await getPosition(4000)) ?? (v.address?.lat != null && v.address.lng != null ? { lat: v.address.lat, lng: v.address.lng } : null);
      await api.post("clinic", `/home-visits/${v.id}/sos`, pos ? { lat: pos.lat, lng: pos.lng } : {}); haptic.error(); setSent(true); toast.show(t("clinic.round.sosSent"), "error");
    } catch { toast.show(t("wcStaff.field.sosFailed"), "error"); void Linking.openURL(`tel:${emergencyNumber(marketCode)}`); }
    finally { setTimeout(() => setPct(0), 1500); }
  };
  const start = () => { if (!online) { void Linking.openURL(`tel:${emergencyNumber(marketCode)}`); return; } haptic.press(); setPct(0); timer.current = setInterval(() => setPct((p) => { const n = p + 10; if (n >= 100) { if (timer.current) clearInterval(timer.current); void fire(); return 100; } return n; }), 120); };
  const stop = () => { if (timer.current) clearInterval(timer.current); setPct((p) => (p >= 100 ? p : 0)); };
  return <View style={{ gap: 4 }}>
    <Pressable onPressIn={start} onPressOut={stop} testID="field-sos" accessibilityRole="button" accessibilityLabel={online ? t("wcStaff.field.sosHold") : t("wcStaff.field.sosCall", { n: emergencyNumber(marketCode) })} accessibilityHint={t("wcStaff.field.sosHint")}
      style={{ minHeight: 56, borderRadius: 14, backgroundColor: colors.danger, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8, overflow: "hidden" }}>
      <View style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${pct}%`, backgroundColor: "rgba(0,0,0,0.25)" }} />
      <Icon name="alert" color="#fff" /><T weight="semibold" color="#fff">{online ? t("wcStaff.field.sosHold") : t("wcStaff.field.sosCall", { n: emergencyNumber(marketCode) })}</T>
    </Pressable>
    {sent ? <T variant="caption" muted testID="sos-sent">{t("clinic.round.sosSent")}</T> : null}
  </View>;
}

export const VisitFacts = ({ v, lang }: { v: FieldVisit; lang: string }) => { const { t } = useTranslation(); return <View style={{ gap: 4 }}>
  {v.plannedStartsAt ? <KV k={t("wcStaff.field.time")} v={new Date(v.plannedStartsAt).toLocaleTimeString(intlTag(lang), { hour: "2-digit", minute: "2-digit" })} /> : null}
  <KV k={t("wcStaff.field.address")} v={v.address?.masked ? t("clinic.rounds.masked") : v.address?.line1 ?? "-"} />
</View>; };

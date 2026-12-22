import { ArrowLeft, Receipt, Refrigerator, RotateCcw } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { newId } from "../newId";
import { draftProblem, emptyDraft, fridgeScanDrafts, scannedToDrafts, type DraftItem } from "../review";
import { MAX_FRIDGE_PHOTOS, scanFridgePhotos, scanPhoto } from "../scanClient";
import { DAILY_SCAN_LIMIT, recordScan, refreshAiUsage, scansLeftToday } from "../scanLimit";
import { useUsesLeft } from "../useAiUsage";
import { estimateScanSeconds, timedScan } from "../scanTiming";
import type { FridgeItem, ScanResult } from "../types";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";
import { ReviewRow } from "./ReviewRow";
import { ScanningView } from "./ScanningView";

/** What's being scanned: the food at home now, or a receipt (or haul) of food just bought. */
type ScanMode = "fridge" | "receipt";

type Stage =
  | { kind: "choose" }
  | { kind: "capture" }
  | { kind: "scanning" }
  | { kind: "review"; photoKind: ScanResult["photoKind"] }
  | { kind: "error"; message: string };

interface Photo {
  id: string;
  file: File;
  url: string;
}

interface ScanSheetProps {
  /** What's in the fridge now, so a fridge scan updates those items instead of adding them twice. */
  items: FridgeItem[];
  onClose: () => void;
  onAdd: (drafts: DraftItem[]) => void;
}

const FRIDGE_MESSAGES = ["Reading your photos…", "Spotting what's on each shelf…", "Judging how much is left…", "Estimating expiry dates…"];

const TITLES: Record<ScanMode, string> = { fridge: "Scan your fridge or pantry", receipt: "Scan a receipt" };

export function ScanSheet({ items, onClose, onAdd }: ScanSheetProps) {
  const [stage, setStage] = useState<Stage>({ kind: "choose" });
  const [mode, setMode] = useState<ScanMode>("fridge");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [drafts, setDrafts] = useState<DraftItem[]>([]);
  const [showProblems, setShowProblems] = useState(false);
  const scansLeft = useUsesLeft(scansLeftToday);
  // Another device may have scanned since Homely was opened.
  useEffect(() => void refreshAiUsage(), []);
  const [estimateSeconds, setEstimateSeconds] = useState(0);
  // Each scan gets a number so a slow, outdated scan can't overwrite a newer one.
  const latestScan = useRef(0);
  // Every preview URL still in use, so they can all be freed when the dialog closes.
  const liveUrls = useRef(new Set<string>());

  // Ignore a scan that finishes after the dialog has closed.
  useEffect(() => () => void latestScan.current++, []);

  // Free the previews' memory when the dialog closes.
  useEffect(() => {
    const urls = liveUrls.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  function toPhoto(file: File): Photo {
    const url = URL.createObjectURL(file);
    liveUrls.current.add(url);
    return { id: newId(), file, url };
  }

  function freePhotos(gone: Photo[]) {
    for (const photo of gone) {
      URL.revokeObjectURL(photo.url);
      liveUrls.current.delete(photo.url);
    }
  }

  function chooseMode(next: ScanMode) {
    setMode(next);
    setStage({ kind: "capture" });
  }

  function backToChoose() {
    freePhotos(photos);
    setPhotos([]);
    setStage({ kind: "choose" });
  }

  async function runScan(files: File[]) {
    if (scansLeftToday() === 0) {
      setStage({ kind: "error", message: `You've used today's ${DAILY_SCAN_LIMIT} scans. They reset tomorrow.` });
      return;
    }
    const scanId = ++latestScan.current;
    setEstimateSeconds(estimateScanSeconds(mode, files.length));
    setStage({ kind: "scanning" });
    try {
      const knownNames = [...new Set(items.map((item) => item.name))];
      const result = await timedScan(mode, files.length, () => (mode === "fridge" ? scanFridgePhotos(files, knownNames) : scanPhoto(files[0])));
      recordScan();
      if (scanId !== latestScan.current) return;
      setDrafts(mode === "fridge" ? fridgeScanDrafts(result.items, items) : scannedToDrafts(result.items));
      setShowProblems(false);
      setStage({ kind: "review", photoKind: result.photoKind });
    } catch (error) {
      if (scanId !== latestScan.current) return;
      setStage({ kind: "error", message: error instanceof Error ? error.message : "Something went wrong." });
    }
  }

  /** A receipt is one photo, scanned right away; fridge photos collect until the person taps Scan. */
  function handleFilesChosen(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])];
    event.target.value = "";
    if (files.length === 0 || scansLeft === 0) return;
    if (mode === "receipt") {
      freePhotos(photos);
      const photo = toPhoto(files[0]);
      setPhotos([photo]);
      void runScan([photo.file]);
      return;
    }
    const room = MAX_FRIDGE_PHOTOS - photos.length;
    setPhotos([...photos, ...files.slice(0, room).map(toPhoto)]);
  }

  function retakePhoto(id: string, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const replacement = toPhoto(file);
    freePhotos(photos.filter((photo) => photo.id === id));
    setPhotos(photos.map((photo) => (photo.id === id ? replacement : photo)));
  }

  function removePhoto(id: string) {
    freePhotos(photos.filter((photo) => photo.id === id));
    setPhotos(photos.filter((photo) => photo.id !== id));
  }

  function retakeAll() {
    freePhotos(photos);
    setPhotos([]);
  }

  /** Back to the photos (from the review or an error), keeping them so one can be retaken or more added. */
  function backToPhotos() {
    latestScan.current++;
    if (mode === "receipt") {
      freePhotos(photos);
      setPhotos([]);
    }
    setDrafts([]);
    setStage({ kind: "capture" });
  }

  function updateDraft(updated: DraftItem) {
    setDrafts((current) => current.map((draft) => (draft.key === updated.key ? updated : draft)));
  }

  function addToFridge() {
    if (drafts.some((draft) => draftProblem(draft) !== null)) {
      setShowProblems(true);
      return;
    }
    onAdd(drafts);
  }

  const reviewing = stage.kind === "review" && drafts.length > 0;
  const capturingFridge = stage.kind === "capture" && mode === "fridge";
  const updatedCount = drafts.filter((draft) => draft.matchId).length;
  const newCount = drafts.length - updatedCount;
  const addLabel =
    updatedCount === 0
      ? `Add ${drafts.length} item${drafts.length === 1 ? "" : "s"} to fridge`
      : newCount === 0
        ? `Update ${updatedCount} item${updatedCount === 1 ? "" : "s"}`
        : `Add ${newCount} new, update ${updatedCount}`;
  const title =
    stage.kind === "review" ? `Found ${drafts.length} item${drafts.length === 1 ? "" : "s"}` : stage.kind === "choose" ? "Scan groceries" : TITLES[mode];

  return (
    <Dialog
      title={title}
      onClose={onClose}
      className="scan-dialog"
      footer={
        reviewing ? (
          <button className="btn btn-primary btn-large btn-full" onClick={addToFridge}>
            {addLabel}
          </button>
        ) : (
          capturingFridge &&
          photos.length > 0 && (
            <button className="btn btn-primary btn-large btn-full" onClick={() => void runScan(photos.map((photo) => photo.file))}>
              Scan {photos.length} photo{photos.length === 1 ? "" : "s"}
            </button>
          )
        )
      }
    >
      {scansLeft === 0 && (stage.kind === "choose" || stage.kind === "capture") && (
        <div className="message-stage">
          <span className="message-icon">
            <Icon name="info" size={26} />
          </span>
          <p>You've used today's {DAILY_SCAN_LIMIT} scans. They reset tomorrow. You can still add items by hand in My Fridge.</p>
        </div>
      )}

      {stage.kind === "choose" && scansLeft > 0 && (
        <div className="pick-stage">
          <p className="dialog-hint">What would you like to scan?</p>
          <button className="pick-option pick-option-primary" onClick={() => chooseMode("fridge")}>
            <span className="pick-icon">
              <Refrigerator size={22} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <span>
              <strong>Scan your fridge or pantry</strong>
              <small>Take photos of your shelves to log the food you already have</small>
            </span>
          </button>
          <button className="pick-option" onClick={() => chooseMode("receipt")}>
            <span className="pick-icon">
              <Receipt size={22} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <span>
              <strong>Scan a receipt</strong>
              <small>Or groceries you just bought, laid out on a counter</small>
            </span>
          </button>
          <ScanFinePrint scansLeft={scansLeft} />
        </div>
      )}

      {stage.kind === "capture" && scansLeft > 0 && (
        <div className="pick-stage">
          <button className="link-button scan-back" onClick={backToChoose}>
            <ArrowLeft size={15} aria-hidden="true" /> Back
          </button>
          {mode === "fridge" ? (
            <>
              <p className="dialog-hint">
                Take as many photos as you need to show everything: each fridge shelf, the door, the freezer, your pantry. Homely counts each food
                once, even if it's in more than one photo.
              </p>
              {photos.length > 0 && (
                <>
                  <ul className="scan-photos" aria-label="Your photos">
                    {photos.map((photo, index) => (
                      <li key={photo.id} className="scan-photo">
                        <img src={photo.url} alt={`Photo ${index + 1}`} />
                        <div className="scan-photo-actions">
                          <label className="scan-photo-button">
                            <RotateCcw size={13} aria-hidden="true" /> Retake
                            <input
                              type="file"
                              accept="image/*"
                              capture="environment"
                              onChange={(event) => retakePhoto(photo.id, event)}
                              aria-label={`Retake photo ${index + 1}`}
                              hidden
                            />
                          </label>
                          <button className="scan-photo-button" onClick={() => removePhoto(photo.id)} aria-label={`Remove photo ${index + 1}`}>
                            <Icon name="close" size={13} />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                  <div className="scan-photos-bar">
                    <span>
                      {photos.length} of {MAX_FRIDGE_PHOTOS} photos
                    </span>
                    <button className="link-button" onClick={retakeAll}>
                      <RotateCcw size={14} aria-hidden="true" /> Retake all
                    </button>
                  </div>
                </>
              )}
              {photos.length < MAX_FRIDGE_PHOTOS && (
                <PhotoPickers multiple onChange={handleFilesChosen} first={photos.length === 0} />
              )}
            </>
          ) : (
            <>
              <p className="dialog-hint">Take a photo of a grocery receipt, or of the groceries themselves laid out on a counter.</p>
              <PhotoPickers multiple={false} onChange={handleFilesChosen} first />
            </>
          )}
          <ScanFinePrint scansLeft={scansLeft} />
        </div>
      )}

      {stage.kind === "scanning" && (
        <ScanningView
          photoUrl={photos[0]?.url ?? null}
          messages={mode === "fridge" ? FRIDGE_MESSAGES : undefined}
          photoCount={photos.length}
          estimateSeconds={estimateSeconds}
        />
      )}

      {stage.kind === "error" && (
        <div className="message-stage" role="alert">
          <span className="message-icon message-icon-error">
            <Icon name="warning" size={26} />
          </span>
          <p>{stage.message}</p>
          <div className="button-row">
            {photos.length > 0 && (
              <button className="btn btn-primary" onClick={() => void runScan(photos.map((photo) => photo.file))}>
                Try again
              </button>
            )}
            <button className="btn" onClick={backToPhotos}>
              {mode === "fridge" ? "Change photos" : "Use a different photo"}
            </button>
          </div>
        </div>
      )}

      {stage.kind === "review" && drafts.length === 0 && (
        <div className="message-stage">
          <span className="message-icon">
            <Icon name="search" size={26} />
          </span>
          <p>
            {stage.photoKind === "other"
              ? mode === "fridge"
                ? "That doesn't look like a fridge, freezer, or pantry."
                : "That doesn't look like a receipt or groceries."
              : "No food or drinks found in these photos."}
          </p>
          <div className="button-row">
            <button className="btn btn-primary" onClick={backToPhotos}>
              {mode === "fridge" ? "Retake photos" : "Try another photo"}
            </button>
            <button className="btn" onClick={() => setDrafts([emptyDraft()])}>
              Add an item by hand
            </button>
          </div>
        </div>
      )}

      {reviewing && (
        <>
          <div className="review-head">
            <p className="dialog-hint">
              {mode === "fridge"
                ? "Here's what Homely saw, with amounts judged from your photos. Fix anything before adding."
                : "Check these over. Tap anything to fix it before adding."}
            </p>
            {mode === "fridge" && (
              <button className="link-button" onClick={backToPhotos}>
                <RotateCcw size={14} aria-hidden="true" /> Retake photos
              </button>
            )}
          </div>
          <ul className="review-list">
            <AnimatePresence initial={true}>
              {drafts.map((draft, index) => (
                <ReviewRow
                  key={draft.key}
                  draft={draft}
                  index={index}
                  problem={showProblems ? draftProblem(draft) : null}
                  onChange={updateDraft}
                  onRemove={() => setDrafts((current) => current.filter((other) => other.key !== draft.key))}
                />
              ))}
            </AnimatePresence>
          </ul>
          <button className="btn btn-ghost btn-full add-row-button" onClick={() => setDrafts((current) => [...current, emptyDraft()])}>
            <Icon name="plus" size={15} /> Add a missing item
          </button>
        </>
      )}
    </Dialog>
  );
}

/** "Take a photo" (camera) and "Choose photos" (library). The first time, taking a photo is the main option. */
function PhotoPickers({ multiple, first, onChange }: { multiple: boolean; first: boolean; onChange: (event: ChangeEvent<HTMLInputElement>) => void }) {
  return (
    <>
      <label className={`pick-option ${first ? "pick-option-primary" : ""}`}>
        <span className="pick-icon">
          <Icon name="camera" size={22} />
        </span>
        <span>
          <strong>{first ? "Take a photo" : "Take another photo"}</strong>
          <small>Opens your camera</small>
        </span>
        <input type="file" accept="image/*" capture="environment" onChange={onChange} hidden />
      </label>
      <label className="pick-option">
        <span className="pick-icon">
          <Icon name="image" size={22} />
        </span>
        <span>
          <strong>{multiple ? "Choose photos" : "Choose a photo"}</strong>
          <small>From your photo library or files</small>
        </span>
        <input type="file" accept="image/*" multiple={multiple} onChange={onChange} hidden />
      </label>
    </>
  );
}

function ScanFinePrint({ scansLeft }: { scansLeft: number }) {
  return (
    <p className="scan-fine-print">
      {scansLeft} of {DAILY_SCAN_LIMIT} scans left today · Photos are sent to Google Gemini to be read, so keep card numbers and personal papers
      out of the shot.
    </p>
  );
}

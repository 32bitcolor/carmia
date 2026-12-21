"use client";

/** The organization's question library as the banks page sees it: list (loaded when the page opens), add, update, save, unlink. */
import { addBank, setBankField, type Y } from "@carmia/collab";
import type { Course } from "@carmia/schema";
import { useEffect, useMemo, useState } from "react";
import { getLibraryBankAction, listLibraryBanksAction, saveBankToLibraryAction } from "@/app/banks/actions";
import type { BankLibrary } from "../QuizEditor";
import type { Guard } from "./use-edit-guards";
import type { WorkspaceView } from "./use-workspace-nav";

export function useBankLibrary({
  doc,
  course,
  view,
  safe,
  step,
  fail,
  notify,
}: {
  doc: Y.Doc;
  course: Course | null;
  view: WorkspaceView;
  safe: Guard;
  step: Guard;
  fail: (e: unknown) => void;
  notify: (text: string) => void;
}) {
  const [libraryBanks, setLibraryBanks] = useState<BankLibrary["banks"]>(null);
  useEffect(() => {
    if (view !== "banks") return;
    let live = true;
    listLibraryBanksAction().then((r) => live && r.ok && setLibraryBanks(r.banks));
    return () => {
      live = false;
    };
  }, [view]);

  return useMemo(
    (): BankLibrary => ({
      banks: libraryBanks,
      add: async (libraryId) => {
        const r = await getLibraryBankAction(libraryId);
        if (!r.ok) return fail(new Error(r.error));
        step(safe(() => void addBank(doc, { title: r.title, questions: r.questions, libraryId, libraryVersion: r.version })))();
      },
      update: async (bankId, libraryId) => {
        const r = await getLibraryBankAction(libraryId);
        if (!r.ok) return fail(new Error(r.error));
        step(
          safe(() => {
            setBankField(doc, bankId, ["title"], r.title);
            setBankField(doc, bankId, ["questions"], r.questions);
            setBankField(doc, bankId, ["libraryVersion"], r.version);
          }),
        )();
        notify(`Updated to version ${r.version}.`);
      },
      save: async (bankId) => {
        const b = course?.banks.find((x) => x.id === bankId);
        if (!b) return;
        const r = await saveBankToLibraryAction({ title: b.title, questions: b.questions });
        if (!r.ok) return fail(new Error(r.error));
        step(
          safe(() => {
            setBankField(doc, bankId, ["libraryId"], r.id);
            setBankField(doc, bankId, ["libraryVersion"], r.version);
          }),
        )();
        setLibraryBanks(null);
        listLibraryBanksAction().then((x) => x.ok && setLibraryBanks(x.banks));
        notify("Saved to the library. This bank is now linked to it.");
      },
      unlink: step(
        safe((bankId: string) => {
          setBankField(doc, bankId, ["libraryId"], undefined);
          setBankField(doc, bankId, ["libraryVersion"], undefined);
        }),
      ),
    }),
    [libraryBanks, course, doc, safe, step, fail, notify],
  );
}

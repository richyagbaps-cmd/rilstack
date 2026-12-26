"use client";

import { useEffect, useState } from "react";

// The browser's own voices. A Nigerian woman's voice is picked first when the device has one:
// Microsoft Edge carries "Ezinne", an English (Nigeria) voice; Android carries English (Nigeria) too.
const FEMALE =
  /ezinne|female|woman|zira|aria|jenny|ava|samantha|karen|moira|tessa|serena|libby|sonia|natasha|hazel|susan|fiona|victoria|allison|joanna|salli|kendra|emma|michelle|leah|asilia|imani|ama|zuri|yaa|thandi|catherine|clara|nicky|kathy|vicki|kate|amy/i;
const MALE = /\b(male|abeo|david|mark|guy|ryan|daniel|george|james|tom|fred|alex|arthur|oliver|thomas|eric|christopher|roger|aaron|gordon|rishi|luca|reed|rocko|grandpa|eddy|ralph|albert|junior)\b/i;

export function voiceScore(v: SpeechSynthesisVoice) {
  const lang = v.lang.toLowerCase().replace("_", "-");
  const female = FEMALE.test(v.name) && !MALE.test(v.name);
  const male = MALE.test(v.name);
  let s = 0;
  if (/ezinne/i.test(v.name)) s = 100;
  else if (lang.startsWith("ig")) s = 92;
  else if (lang === "en-ng") s = male ? 60 : 90;
  else if (/^en-(gh|ke|za|tz|ug)/.test(lang)) s = male ? 40 : 70;
  else if (lang.startsWith("en")) s = female ? 50 : male ? 10 : 30;
  else return -1;
  if (/natural|neural|online|premium|enhanced/i.test(v.name)) s += 4;
  return s;
}

export function useVoices() {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [supported, setSupported] = useState(true);
  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setSupported(false);
      return;
    }
    const load = () =>
      setVoices(
        speechSynthesis
          .getVoices()
          .filter((v) => voiceScore(v) >= 0)
          .sort((a, b) => voiceScore(b) - voiceScore(a) || a.name.localeCompare(b.name)),
      );
    load();
    speechSynthesis.addEventListener("voiceschanged", load);
    return () => speechSynthesis.removeEventListener("voiceschanged", load);
  }, []);
  return { voices, supported };
}

/** Break a page into short pieces: long speeches get cut off in some browsers. */
export function pieces(text: string): string[] {
  const sentences = text.match(/[^.!?]+(?:[.!?]+[’”"]?|$)\s*/g) ?? [];
  const out: string[] = [];
  for (const raw of sentences) {
    const s = raw.trim();
    if (!s) continue;
    if (s.length > 240) {
      let cur = "";
      for (const part of s.split(/(?<=[,;:—])\s+/)) {
        if ((cur + " " + part).length > 220 && cur) {
          out.push(cur);
          cur = part;
        } else cur = cur ? `${cur} ${part}` : part;
      }
      if (cur) out.push(cur);
    } else if (out.length && out[out.length - 1].length + s.length < 160) out[out.length - 1] += " " + s;
    else out.push(s);
  }
  return out;
}

export const niceVoiceName = (v: SpeechSynthesisVoice) =>
  v.name
    .replace(/^Microsoft\s+/i, "")
    .replace(/\s+Online\s*\(Natural\)/i, " (natural)")
    .replace(/\s*-\s*English\s*\(([^)]+)\)/i, " · $1");

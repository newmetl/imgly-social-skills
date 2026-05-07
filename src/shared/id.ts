import { customAlphabet } from "nanoid";

const lowercaseBase32 = "abcdefghijklmnopqrstuvwxyz234567";
const make = customAlphabet(lowercaseBase32, 6);

export function newTemplateId(): string {
  return `tpl_${make()}`;
}

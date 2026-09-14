import { domainToASCII, domainToUnicode } from 'node:url';
import { z } from 'zod';
import { idnaValidCodePoint } from './idna-valid-ranges';
import { combiningCodePoint, unsafeEmailCodePoint } from './unicode-safety';
import { bidiClass } from './unicode-bidi';
import { codePointLength, normalizeEmail, normalizeSpacing, trimText } from './text';

class EmailSyntaxError extends Error {}
const invalid = (reason: string): never => { throw new EmailSyntaxError(reason); };
const safeUnicode = (value: string): boolean => ![...value].some(character => unsafeEmailCodePoint(character.codePointAt(0)!)) && !(value && combiningCodePoint(value.codePointAt(0)!));
const atomCharacter = /^[a-zA-Z0-9_!#$%&'*+\-/=?^`{|}~.]$/;
const reservedDomains = new Set(['arpa','invalid','local','localhost','onion','test']);

function validBidi(characters: string[]): boolean {
  const directions = characters.map(character => bidiClass(character.codePointAt(0)!));
  if (directions.some(direction => !direction)) return false;
  if (!directions.some(direction => ['R','AL','AN'].includes(direction))) return true;
  const rtl = ['R','AL'].includes(directions[0]!);
  if (!rtl && directions[0] !== 'L') return false;
  let ending = false, numberType: string | undefined;
  for (const direction of directions) {
    if (!(rtl ? ['R','AL','AN','EN','ES','CS','ET','ON','BN','NSM'] : ['L','EN','ES','CS','ET','ON','BN','NSM']).includes(direction)) return false;
    if ((rtl ? ['R','AL','EN','AN'] : ['L','EN']).includes(direction)) ending = true;
    else if (direction !== 'NSM') ending = false;
    if (rtl && ['AN','EN'].includes(direction)) { if (numberType && direction !== numberType) return false; numberType = direction; }
  }
  return ending;
}

function contextAllowed(characters: string[], index: number): boolean {
  const point = characters[index]!.codePointAt(0)!;
  if (point === 0xb7) return characters[index-1] === 'l' && characters[index+1] === 'l';
  if (point === 0x375) return /\p{Script=Greek}/u.test(characters[index+1] ?? '');
  if (point === 0x5f3 || point === 0x5f4) return /\p{Script=Hebrew}/u.test(characters[index-1] ?? '');
  if (point === 0x30fb) return characters.some(character => character !== '\u30fb' && /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u.test(character));
  if (point >= 0x660 && point <= 0x669) return !characters.some(character => /[\u06f0-\u06f9]/u.test(character));
  if (point >= 0x6f0 && point <= 0x6f9) return !characters.some(character => /[\u0660-\u0669]/u.test(character));
  return false;
}

// EmailStr compatibility: SMTPUTF8 local parts, NFC, display-name stripping,
// IDNA domains, no DNS lookup, no quoted local parts or domain literals. Node
// ICU performs UTS46/Bidi processing; the frozen PVALID data and CONTEXTO checks
// reject symbols accepted by URL hostnames but forbidden by reference IDNA2008.
export function validatedEmail(input: string): string {
  if (codePointLength(input) > 2048) invalid('Length must not exceed 2048 characters');
  let address = trimText(input);
  const pretty = /^(.*?)<([^<>]+)>$/su.exec(address);
  if (pretty) {
    const name = normalizeSpacing(pretty[1]!);
    const plainName = /^[\p{L}\p{N}_!#$%&'*+\-/=?^`{|}~]+(?: [\p{L}\p{N}_!#$%&'*+\-/=?^`{|}~]+)*$/u;
    if (!name || plainName.test(name) || (name.startsWith('"') && name.endsWith('"') && name.length > 2)) address = trimText(pretty[2]!);
  }
  const at = address.lastIndexOf('@');
  if (at < 0) invalid('An email address must have an @-sign.');
  const rawLocal = address.slice(0,at), rawDomain = address.slice(at+1);
  if (!rawLocal) invalid('There must be something before the @-sign.');
  if (!rawDomain) invalid('There must be something after the @-sign.');
  if (rawLocal.startsWith('"')) invalid('Quoting the part before the @-sign is not allowed here.');
  const local = rawLocal.normalize('NFC');
  for (const value of [rawLocal,local]) {
    if (!safeUnicode(value) || [...value].some(character => character.codePointAt(0)! < 128 && !atomCharacter.test(character))) invalid('The email address contains invalid or unsafe characters before the @-sign.');
    if (value.startsWith('.')) invalid('An email address cannot start with a period.');
    if (value.endsWith('.')) invalid('An email address cannot have a period immediately before the @-sign.');
    if (value.includes('..')) invalid('An email address cannot have two periods in a row.');
  }
  if (!safeUnicode(rawDomain) || [...rawDomain].some(character => character.codePointAt(0)! < 128 && !/[a-zA-Z0-9.-]/.test(character))) invalid('The part after the @-sign contains invalid or unsafe characters.');
  const ascii = domainToASCII(rawDomain);
  if (!ascii || ascii.length > 253 || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)*$/.test(ascii)) invalid('The part after the @-sign is not valid IDNA.');
  if (!ascii.includes('.')) invalid('The part after the @-sign is not valid. It should have a period.');
  if (!/[a-z]$/.test(ascii)) invalid('The part after the @-sign is not valid. It is not within a valid top-level domain.');
  if (reservedDomains.has(ascii.split('.').at(-1)!)) invalid('The part after the @-sign is a special-use or reserved name that cannot be used with email.');
  const domain = domainToUnicode(ascii);
  if (!domain || !safeUnicode(domain)) invalid('The part after the @-sign is not valid IDNA.');
  const labels = domain.split('.'), asciiLabels = ascii.split('.');
  for (let index = 0; index < labels.length; index++) {
    const label = labels[index]!, characters = [...label];
    if (!label || asciiLabels[index]!.length > 63 || label.startsWith('-') || label.endsWith('-') || label.slice(2,4) === '--' || /^\p{M}/u.test(label)) invalid('The part after the @-sign is not valid IDNA.');
    if (characters.some((character,position) => !idnaValidCodePoint(character.codePointAt(0)!) && !contextAllowed(characters,position))) invalid('The part after the @-sign is not valid IDNA.');
    if (!validBidi(characters)) invalid('The part after the @-sign is not valid IDNA.');
  }
  if ([address,local+'@'+domain,local+'@'+ascii].some(value => Buffer.byteLength(value,'utf8') > 254)) invalid('The email address is too long.');
  return normalizeEmail(local+'@'+domain);
}

export const emailSchema = z.string().transform((value,context) => {
  try { return validatedEmail(value); }
  catch (error) {
    if (!(error instanceof EmailSyntaxError)) throw error;
    context.addIssue({ code: 'custom',message: 'value is not a valid email address: '+error.message,params: { email: true } });
    return z.NEVER;
  }
}).meta({ format: 'email' });

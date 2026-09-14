import { caseFold } from '../src/common/unicode-casefold';
import { codePointLength, normalizeEmail, normalizeSpacing, trimText } from '../src/common/text';
import { fullName, password } from '../src/auth/auth.schemas';

test('uses full reference Unicode case folding for account lookup, not locale-dependent lowercasing', () => {
  expect(normalizeEmail('  Straße@EXAMPLE.edu\u0085')).toBe('strasse@example.edu');
  expect(caseFold('ΟΣ ς ﬃ İ Ꭰꭰ')).toBe('οσ σ ffi i\u0307 ᎠᎠ');
  expect(normalizeEmail(normalizeEmail('Straße@EXAMPLE.edu'))).toBe('strasse@example.edu');
});
test('preserves Python whitespace and Unicode code-point length semantics', () => {
  expect(normalizeSpacing('\u0085Test\u001cStudent\u0085')).toBe('Test Student');
  expect(trimText('\ufeffName\ufeff')).toBe('\ufeffName\ufeff');
  expect(codePointLength('😀')).toBe(1);
  expect(fullName.safeParse('😀')).toMatchObject({ success: false });
  expect(fullName.parse('😀'.repeat(120))).toBe('😀'.repeat(120));
  expect(fullName.safeParse('😀'.repeat(121))).toMatchObject({ success: false });
  expect(password.safeParse('😀'.repeat(7))).toMatchObject({ success: false });
  expect(password.parse('😀'.repeat(128))).toBe('😀'.repeat(128));
  expect(password.safeParse('😀'.repeat(129))).toMatchObject({ success: false });
});

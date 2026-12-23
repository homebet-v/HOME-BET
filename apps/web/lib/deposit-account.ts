export type HouseDepositAccount = {
  holderName: string;
  identityNumber: string;
  alias: string;
  bankName: string;
};

export function depositAccountFields(input: { holder: string; identity: string; alias: string; bank: string }): HouseDepositAccount {
  const holderName = input.holder.trim().replace(/\s+/g, " ");
  const identityNumber = input.identity.replace(/\D/g, "");
  const alias = input.alias.trim().replace(/\s+/g, " ");
  const bankName = input.bank.trim().replace(/\s+/g, " ");
  if (holderName.length < 2 || holderName.length > 80) throw new Error("Indicá el nombre del titular.");
  if (!/^[0-9]{4,12}$/.test(identityNumber)) throw new Error("Indicá el CI del titular.");
  if (alias.length < 3 || alias.length > 40) throw new Error("Indicá el alias de la cuenta.");
  if (bankName.length < 2 || bankName.length > 60) throw new Error("Indicá el banco.");
  return { holderName, identityNumber, alias, bankName };
}

export type ConfiguredDepositAccount = HouseDepositAccount & {
  id: string;
  enabled: boolean;
  cardImage: string | null;
};

export type DepositAccountRow = {
  id: string;
  enabled: boolean;
  holder_name: string;
  identity_number: string;
  alias: string;
  bank_name: string;
  card_image_path: string | null;
  updated_at: string;
};

export function bankCardImage(path: string | null, casinoId: string) {
  const prefix = `${casinoId}/deposit-accounts/`;
  return path?.startsWith(prefix) && /^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(path.slice(prefix.length))
    ? new URL(`/storage/v1/object/public/house-banners/${path}`, process.env.NEXT_PUBLIC_SUPABASE_URL).href
    : null;
}

export type BankCardArtwork = { id: string; bankName: string; image: string | null };
export type BankCardRow = { id: string; bank_name: string; image_path: string };

export function configuredDepositAccount(row: DepositAccountRow, casinoId: string): ConfiguredDepositAccount {
  const cardImage = bankCardImage(row.card_image_path, casinoId);
  return { id: row.id, enabled: row.enabled, holderName: row.holder_name, identityNumber: row.identity_number,
    alias: row.alias, bankName: row.bank_name, cardImage };
}

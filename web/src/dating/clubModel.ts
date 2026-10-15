export type ClubState = {
  active: boolean;
  expires_at: string | null;
  credits: { superlike: number; rewind: number; instant: number };
  style: { plate: string; palette: string } | null;
};
export const emptyClub: ClubState = {
  active: false,
  expires_at: null,
  credits: { superlike: 0, rewind: 0, instant: 0 },
  style: null,
};

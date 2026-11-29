const currentKey = "zone-atlas.current-campaign";
const historyKey = "zone-atlas.campaigns";
const campaignId = /^[a-f0-9]{32}$/;

type CampaignLink = { id: string; title: string };

export function storedCampaign() {
  try {
    const id = localStorage.getItem(currentKey);
    return id && campaignId.test(id) ? id : undefined;
  } catch {
    return undefined;
  }
}

export function campaignHistory(): CampaignLink[] {
  try {
    const history = JSON.parse(localStorage.getItem(historyKey) ?? "[]") as CampaignLink[];
    return history.filter((entry) => entry && campaignId.test(entry.id) && typeof entry.title === "string");
  } catch {
    return [];
  }
}

export function rememberCampaign(entry: CampaignLink) {
  try {
    localStorage.setItem(currentKey, entry.id);
    const others = campaignHistory().filter(({ id }) => id !== entry.id);
    localStorage.setItem(historyKey, JSON.stringify([{ id: entry.id, title: entry.title }, ...others].slice(0, 24)));
  } catch {
    // GM bookmarks are still usable when storage is unavailable.
  }
}

import { supabase } from '../config/supabase.js';

const configCache = new Map();

export const BOT_FOOTER_TEXT = 'Begov Bot • Begov Family System';

export function applyBotFooter(embed, footerText = BOT_FOOTER_TEXT) {
  if (!embed) return embed;
  const text = typeof footerText === 'string' ? footerText.slice(0, 2048) : BOT_FOOTER_TEXT;
  if (!text) return embed;
  return embed.setFooter({ text });
}


export function clearConfigCache(guildId) {
  if (guildId) configCache.delete(guildId);
  else configCache.clear();
}

export async function getGuildConfig(guildId) {
  if (configCache.has(guildId)) {
    return configCache.get(guildId);
  }

  let { data } = await supabase
    .from('guild_config')
    .select('*')
    .eq('guild_id', guildId)
    .maybeSingle();

  if (!data) {
    const defaultRow = {
      guild_id: guildId,
      channels: {},
      categories: {},
      roles: {},
      promotions: {},
      join_roles: { capt: [], rp: [] },
      requirements: {},
      rank_forms: {},
      rankup_forms: {},
      curator_forms: {},
      role_nav: {},
      curator_norms: {},
      curator_reports_period: 14,
      sclad_items: [],
      ticket_settings: { enabled: true, category_id: null, mode: 'delete' },
      reviewers: {},
      event_roles: { capt: [], rp: [], common: [] }
    };

    const { data: newData, error: insErr } = await supabase
      .from('guild_config')
      .upsert([defaultRow], { onConflict: 'guild_id' })
      .select()
      .single();

    if (insErr) {
      console.error('[ConfigManager Init Error]:', insErr.message);
      return defaultRow;
    }
    data = newData || defaultRow;
  }

  configCache.set(guildId, data);
  return data;
}

export async function updateGuildConfig(guildId, section, key, value) {
  const current = await getGuildConfig(guildId);

  let payload;
  if (key === null) {
    payload = {
      ...current,
      guild_id: guildId,
      [section]: value,
      updated_at: new Date().toISOString()
    };
  } else {
    const updatedSection = { ...(current[section] || {}), [key]: value };
    payload = {
      ...current,
      guild_id: guildId,
      [section]: updatedSection,
      updated_at: new Date().toISOString()
    };
  }

  const { data, error } = await supabase
    .from('guild_config')
    .upsert([payload], { onConflict: 'guild_id' })
    .select()
    .single();

  if (error) {
    console.error('[ConfigManager Update Error]:', error.message);
    configCache.set(guildId, payload);
    return payload;
  }

  configCache.set(guildId, data);
  return data;
}

export async function getPanelConfig(guildId, panelKey, defaults = {}) {
  const { data } = await supabase
    .from('panels_config')
    .select('*')
    .eq('guild_id', guildId)
    .eq('panel_key', panelKey)
    .maybeSingle();

  if (data) return data;

  const newPanel = {
    guild_id: guildId,
    panel_key: panelKey,
    title: defaults.title || 'Панель управления',
    description: defaults.description || 'Описание не настроено.',
    color: defaults.color || '#5865F2',
    image_url: defaults.image_url || null,
    footer_text: 'Begov Bot • Begov Family System',
    message_id: defaults.message_id || null,
    channel_id: defaults.channel_id || null,
    extra_data: defaults.extra_data || {}
  };

  const { data: inserted } = await supabase
    .from('panels_config')
    .upsert([newPanel], { onConflict: 'guild_id,panel_key' })
    .select()
    .single();

  return inserted || newPanel;
}

export async function updatePanelConfig(guildId, panelKey, updates) {
  const current = await getPanelConfig(guildId, panelKey);
  const payload = {
    ...current,
    ...updates,
    guild_id: guildId,
    panel_key: panelKey,
    footer_text: 'Begov Bot • Begov Family System'
  };

  const { data, error } = await supabase
    .from('panels_config')
    .upsert([payload], { onConflict: 'guild_id,panel_key' })
    .select()
    .single();

  if (error) {
    console.error('[PanelConfig Update Error]:', error.message);
  }
  return data || payload;
}

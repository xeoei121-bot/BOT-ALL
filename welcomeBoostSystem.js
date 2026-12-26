const { EmbedBuilder, MessageType, PermissionsBitField } = require('discord.js');

const CONFIG = {
  SERVER_NAME: 'تيتانيوم',
  THEME_COLOR: 0x1b3b32,
  WELCOME_CHANNEL_ID: '1495466678136606942',
  BOOST_CHANNEL_ID: '1495466678136606942',
  CHANNELS: [
    '1472039728948838495',
    '1364389127910588507',
    '1360724826368774224'
  ],
  SERVER_LOGO_EMOJI_NAME: 'emoji_70',
  // اسم إيموجي القلب المتحرك المرفوع في السيرفر (يظهر بجانب "الله يرزقك أضعافها")
  BOOST_HEART_EMOJI_NAME: 'boost_heart',
  // مرجع رابط القلب المتحرك (لا يظهر كصورة بجانب النص في Discord؛ يُستخدم فقط كأيقونة تذييل إن أردت)
  BOOST_HEART_URL: '',
  WELCOME_THUMBNAIL_URL: 'https://www.image2url.com/r2/default/gifs/1798279297277-394515c9-a624-48ba-ba18-eeea9838b514.gif',
  SERVER_LOGO_URL: 'https://www.image2url.com/r2/default/gifs/1798279297277-394515c9-a624-48ba-ba18-eeea9838b514.gif',
  WELCOME_BANNER_URL: 'https://www.image2url.com/r2/default/gifs/1798279641280-720ee1be-628e-452f-92d7-cc7900517dea.gif'
};

const BOOST_MESSAGE_TYPES = new Set([
  MessageType.GuildBoost,
  MessageType.GuildBoostTier1,
  MessageType.GuildBoostTier2,
  MessageType.GuildBoostTier3
]);

function isSnowflake(id) {
  return typeof id === 'string' && /^\d{17,20}$/.test(id.trim());
}

function getBoostLevelText(level) {
  if (!level) return 'المستوى 0';
  return `المستوى ${level}`;
}

function resolveGuildEmojiByName(guild, name) {
  if (!guild || !name) return null;
  const target = name.trim().toLowerCase();
  return guild.emojis.cache.find((e) => e.name && e.name.toLowerCase() === target) || null;
}

function formatEmojiTag(emoji, fallback = '') {
  if (!emoji) return fallback;
  return emoji.animated ? `<a:${emoji.name}:${emoji.id}>` : `<:${emoji.name}:${emoji.id}>`;
}

function resolveLogoEmoji(guild) {
  return resolveGuildEmojiByName(guild, CONFIG.SERVER_LOGO_EMOJI_NAME);
}

function formatEmojiPrefix(guild) {
  const emoji = resolveLogoEmoji(guild);
  return formatEmojiTag(emoji, '•');
}

async function sendBoostEmbed(guild, member) {
  if (!isSnowflake(CONFIG.BOOST_CHANNEL_ID) || !member) return;
  const channel = await guild.channels.fetch(CONFIG.BOOST_CHANNEL_ID).catch(() => null);
  if (!channel || !channel.isTextBased()) return;

  const heartEmoji = resolveGuildEmojiByName(guild, CONFIG.BOOST_HEART_EMOJI_NAME);
  const heartTag = formatEmojiTag(heartEmoji, '');
  const blessingLine = heartTag
    ? `الله يرزقك أضعافها ${heartTag}`
    : 'الله يرزقك أضعافها';

  const embed = new EmbedBuilder()
    .setTitle('بوست جديد!')
    .setColor(CONFIG.THEME_COLOR)
    .setDescription(
      [
        `شكراً <@${member.id}> على دعمك لـ **${CONFIG.SERVER_NAME}**`,
        `عدد البوستات: **${guild.premiumSubscriptionCount ?? 0}**`,
        `مستوى السيرفر: **${getBoostLevelText(guild.premiumTier)}**`,
        '',
        blessingLine
      ].join('\n')
    )
    .setTimestamp();

  if (CONFIG.BOOST_HEART_URL && CONFIG.BOOST_HEART_URL.trim()) {
    embed.setFooter({
      text: CONFIG.SERVER_NAME,
      iconURL: CONFIG.BOOST_HEART_URL.trim()
    });
  }

  if (CONFIG.SERVER_LOGO_URL && CONFIG.SERVER_LOGO_URL.trim()) {
    embed.setThumbnail(CONFIG.SERVER_LOGO_URL.trim());
  }

  const msg = await channel
    .send({
      content: `<@${member.id}>`,
      embeds: [embed]
    })
    .catch(() => null);

  const logoEmoji = resolveLogoEmoji(guild);
  if (msg && logoEmoji) {
    await msg.react(logoEmoji.id).catch(() => {});
  }
}

function initWelcomeBoostSystem(client) {
  if (client.__welcomeBoostInitialized) return;
  client.__welcomeBoostInitialized = true;

  const recentBoostAlerts = new Map();

  function shouldSkipDuplicateBoost(userId) {
    const now = Date.now();
    const last = recentBoostAlerts.get(userId) || 0;
    if (now - last < 15000) return true;
    recentBoostAlerts.set(userId, now);
    return false;
  }

  client.on('guildMemberAdd', async (member) => {
    if (!isSnowflake(CONFIG.WELCOME_CHANNEL_ID)) return;
    const channel = await member.guild.channels.fetch(CONFIG.WELCOME_CHANNEL_ID).catch(() => null);
    if (!channel || !channel.isTextBased()) return;

    const badge = formatEmojiPrefix(member.guild);
    const memberNumber = member.guild.memberCount;
    const roomsList = CONFIG.CHANNELS.filter(isSnowflake)
      .map((id) => `➔ <#${id}>`)
      .join('\n');

    const descriptionLines = [
      `حياك الله <@${member.id}> في **${CONFIG.SERVER_NAME}**`,
      `نورت السيرفر، أنت العضو رقم **${memberNumber}**`,
      '',
      `${badge} **لا تنسى تشوف:**`,
      roomsList || '—',
      '',
      `${badge} نتمنى لك وقت ممتع`
    ];

    const embed = new EmbedBuilder()
      .setTitle(`${badge} عضو جديد في ${CONFIG.SERVER_NAME}`)
      .setColor(CONFIG.THEME_COLOR)
      .setDescription(descriptionLines.join('\n'))
      .setTimestamp();

    if (CONFIG.WELCOME_THUMBNAIL_URL && CONFIG.WELCOME_THUMBNAIL_URL.trim()) {
      embed.setThumbnail(CONFIG.WELCOME_THUMBNAIL_URL.trim());
    }

    if (CONFIG.WELCOME_BANNER_URL && CONFIG.WELCOME_BANNER_URL.trim()) {
      embed.setImage(CONFIG.WELCOME_BANNER_URL.trim());
    }

    const msg = await channel
      .send({
        content: `<@${member.id}>`,
        embeds: [embed]
      })
      .catch(() => null);

    const logoEmoji = resolveLogoEmoji(member.guild);
    if (msg && logoEmoji) {
      await msg.react(logoEmoji.id).catch(() => {});
    }
  });

  client.on('guildMemberUpdate', async (oldMember, newMember) => {
    const hadBoost = Boolean(oldMember.premiumSince);
    const hasBoost = Boolean(newMember.premiumSince);
    const increasedCount =
      (newMember.premiumSinceTimestamp || 0) > (oldMember.premiumSinceTimestamp || 0);

    if (!hasBoost || (hadBoost && !increasedCount)) return;
    if (shouldSkipDuplicateBoost(newMember.id)) return;

    await sendBoostEmbed(newMember.guild, newMember);
  });

  client.on('messageCreate', async (message) => {
    if (!message.guild) return;

    if (!message.author.bot && message.content.trim().toLowerCase() === '!testboost') {
      const member =
        message.member || (await message.guild.members.fetch(message.author.id).catch(() => null));
      if (!member?.permissions?.has(PermissionsBitField.Flags.Administrator)) return;

      await sendBoostEmbed(message.guild, member);
      await message.reply('✅ تم إرسال تجربة البوست.').catch(() => {});
      return;
    }

    if (!BOOST_MESSAGE_TYPES.has(message.type)) return;
    const member =
      message.member || (await message.guild.members.fetch(message.author.id).catch(() => null));
    if (!member) return;
    if (shouldSkipDuplicateBoost(member.id)) return;

    await sendBoostEmbed(message.guild, member);
  });
}

module.exports = { initWelcomeBoostSystem };

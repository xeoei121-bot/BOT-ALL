const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  PermissionsBitField
} = require('discord.js');

const CONFIG = {
  // الروم المسموح فيه تشغيل الأمر واعتماد الأندية
  CLUB_SETUP_CHANNEL_ID: '1495466678136606942',
  // الرتب المسموح لها تشغيل الأمر واعتماد الأندية
  ALLOWED_ROLE_IDS: [
    '1495462892026200104'
  ],
  // رتب الإدارة/اللجنة التي تأخذ صلاحيات كاملة على رومات الأندية الصوتية
  STAFF_ROLE_IDS: [
    // 'آيدي_رتبة_إدارة_1'
  ],
  // كاتيجوري الرومات الصوتية للأندية (اتركه فارغاً لو تبيه ينشئه بدون كاتيجوري)
  CLUBS_CATEGORY_ID: '1472196530143498240',
  // رول مرجعي لترتيب رول النادي تحته (اختياري)
  ANCHOR_ROLE_ID: '',
  THEME_COLOR: 0x1b3b32,
  PENDING_TTL_MS: 10 * 60 * 1000
};

const pendingSetups = new Map();

function isSnowflake(id) {
  return typeof id === 'string' && /^\d{17,20}$/.test(id.trim());
}

function hasAllowedRole(member) {
  if (!member) return false;
  if (member.permissions?.has(PermissionsBitField.Flags.Administrator)) return true;
  if (!CONFIG.ALLOWED_ROLE_IDS.length) return false;
  return member.roles.cache.some((r) => CONFIG.ALLOWED_ROLE_IDS.includes(r.id));
}

function parseClubMessage(content) {
  const lines = (content || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const rawFirstLine = lines[0] || '';
  const clubName = rawFirstLine
    .replace(/^(نادي|النادي|club)\s*[:\-–—]?\s*/i, '')
    .replace(/[*_`~#]/g, '')
    .trim()
    .slice(0, 90);

  const mentionMatches = [...(content || '').matchAll(/<@!?(\d{17,20})>/g)];
  const playerIds = [...new Set(mentionMatches.map((m) => m[1]))];

  return { clubName, playerIds };
}

function cleanupPendingSetups() {
  const now = Date.now();
  for (const [key, item] of pendingSetups.entries()) {
    if (now > item.expiresAt) {
      pendingSetups.delete(key);
    }
  }
}

async function applyClubSetup(guild, setup) {
  const { clubName, playerIds } = setup;

  // 1) إيجاد أو إنشاء رول النادي
  let clubRole = guild.roles.cache.find(
    (r) => r.name.trim().toLowerCase() === clubName.toLowerCase()
  );

  if (!clubRole) {
    clubRole = await guild.roles.create({
      name: clubName,
      color: CONFIG.THEME_COLOR,
      mentionable: false,
      reason: `إنشاء رول نادي ${clubName} تلقائياً`
    });
  }

  if (isSnowflake(CONFIG.ANCHOR_ROLE_ID)) {
    const anchor = guild.roles.cache.get(CONFIG.ANCHOR_ROLE_ID);
    if (anchor && clubRole.position >= anchor.position) {
      await clubRole.setPosition(Math.max(1, anchor.position - 1)).catch(() => {});
    }
  }

  // 2) إعداد صلاحيات الروم الصوتي
  const overwrites = [
    {
      id: guild.roles.everyone.id,
      allow: [PermissionsBitField.Flags.ViewChannel],
      deny: [PermissionsBitField.Flags.Connect]
    },
    {
      id: clubRole.id,
      allow: [
        PermissionsBitField.Flags.ViewChannel,
        PermissionsBitField.Flags.Connect,
        PermissionsBitField.Flags.Speak,
        PermissionsBitField.Flags.Stream,
        PermissionsBitField.Flags.UseVAD
      ]
    }
  ];

  for (const staffRoleId of CONFIG.STAFF_ROLE_IDS) {
    if (!isSnowflake(staffRoleId)) continue;
    overwrites.push({
      id: staffRoleId,
      allow: [
        PermissionsBitField.Flags.ViewChannel,
        PermissionsBitField.Flags.Connect,
        PermissionsBitField.Flags.Speak,
        PermissionsBitField.Flags.MuteMembers,
        PermissionsBitField.Flags.DeafenMembers,
        PermissionsBitField.Flags.MoveMembers,
        PermissionsBitField.Flags.ManageChannels
      ]
    });
  }

  // 3) إيجاد أو إنشاء الروم الصوتي للنادي
  const vcName = `${clubName} VC`.slice(0, 100);
  const categoryId = isSnowflake(CONFIG.CLUBS_CATEGORY_ID) ? CONFIG.CLUBS_CATEGORY_ID : undefined;

  let voiceChannel = guild.channels.cache.find(
    (ch) =>
      ch.type === ChannelType.GuildVoice &&
      ch.name.trim().toLowerCase() === vcName.toLowerCase() &&
      (!categoryId || ch.parentId === categoryId)
  );

  if (!voiceChannel) {
    voiceChannel = await guild.channels.create({
      name: vcName,
      type: ChannelType.GuildVoice,
      parent: categoryId,
      permissionOverwrites: overwrites,
      reason: `إنشاء روم صوتي لنادي ${clubName}`
    });
  } else {
    await voiceChannel.permissionOverwrites.set(overwrites).catch(() => {});
  }

  // 4) إعطاء رول النادي لجميع اللاعبين المستخرجين
  let assignedCount = 0;
  const missingIds = [];
  const failedIds = [];

  for (const userId of playerIds) {
    const member = await guild.members.fetch(userId).catch(() => null);
    if (!member) {
      missingIds.push(userId);
      continue;
    }

    if (member.roles.cache.has(clubRole.id)) {
      assignedCount++;
      continue;
    }

    const ok = await member.roles
      .add(clubRole, `تسجيل اللاعب في نادي ${clubName}`)
      .then(() => true)
      .catch(() => false);

    if (ok) assignedCount++;
    else failedIds.push(userId);
  }

  return {
    clubRole,
    voiceChannel,
    assignedCount,
    missingIds,
    failedIds
  };
}

function initClubSetupSystem(client) {
  if (client.__clubSetupInitialized) return;
  client.__clubSetupInitialized = true;

  client.on('messageCreate', async (message) => {
    if (message.author.bot || !message.guild) return;

    const cmd = message.content.trim().split(/\s+/)[0]?.toLowerCase();
    if (cmd !== '!setupclub' && cmd !== '!club') return;

    if (isSnowflake(CONFIG.CLUB_SETUP_CHANNEL_ID) && message.channel.id !== CONFIG.CLUB_SETUP_CHANNEL_ID) {
      return;
    }

    if (!hasAllowedRole(message.member)) {
      return message.reply('❌ هذا الأمر للجنة/الإدارة فقط.').catch(() => {});
    }

    const targetMessage = message.reference?.messageId
      ? await message.channel.messages.fetch(message.reference.messageId).catch(() => null)
      : null;

    if (!targetMessage) {
      return message.reply('❌ لازم ترد (Reply) على رسالة النادي اللي أرسلها العضو ثم تكتب `!setupclub`.').catch(() => {});
    }

    const { clubName, playerIds } = parseClubMessage(targetMessage.content);
    if (!clubName) {
      return message.reply('❌ ما قدرت أستخرج اسم النادي من أول سطر في الرسالة.').catch(() => {});
    }

    if (playerIds.length === 0) {
      return message.reply('❌ ما لقيت أي منشنات لاعبين في الرسالة.').catch(() => {});
    }

    cleanupPendingSetups();

    const setupId = `${message.author.id}_${Date.now()}`;
    pendingSetups.set(setupId, {
      authorId: message.author.id,
      guildId: message.guild.id,
      clubName,
      playerIds,
      expiresAt: Date.now() + CONFIG.PENDING_TTL_MS
    });

    const embed = new EmbedBuilder()
      .setColor(CONFIG.THEME_COLOR)
      .setTitle('معاينة اعتماد النادي')
      .setDescription(
        [
          `**اسم النادي:** ${clubName}`,
          `**عدد اللاعبين المستخرجين:** ${playerIds.length}`,
          `**الروم الصوتي:** \`${clubName} VC\``,
          `**الصلاحيات:** \`@everyone\` يشوف فقط (بدون دخول) • رول النادي (دخول + تكلم + سماع)`
        ].join('\n')
      )
      .setFooter({ text: 'اضغط اعتماد لتنفيذ الإنشاء وتوزيع الرول' });

    const confirmBtn = new ButtonBuilder()
      .setCustomId(`club_confirm:${setupId}`)
      .setLabel('اعتماد')
      .setStyle(ButtonStyle.Success);

    const cancelBtn = new ButtonBuilder()
      .setCustomId(`club_cancel:${setupId}`)
      .setLabel('إلغاء')
      .setStyle(ButtonStyle.Danger);

    await message.reply({
      embeds: [embed],
      components: [new ActionRowBuilder().addComponents(confirmBtn, cancelBtn)]
    }).catch(() => {});
  });

  client.on('interactionCreate', async (interaction) => {
    if (!interaction.isButton() || !interaction.guild) return;

    const [action, setupId] = interaction.customId.split(':');
    if (action !== 'club_confirm' && action !== 'club_cancel') return;

    const setup = pendingSetups.get(setupId);
    if (!setup || Date.now() > setup.expiresAt) {
      pendingSetups.delete(setupId);
      return interaction.reply({ content: '❌ انتهت صلاحية المعاينة.', ephemeral: true }).catch(() => {});
    }

    if (setup.authorId !== interaction.user.id && !hasAllowedRole(interaction.member)) {
      return interaction.reply({ content: '❌ هذه المعاينة ليست لك.', ephemeral: true }).catch(() => {});
    }

    if (action === 'club_cancel') {
      pendingSetups.delete(setupId);
      return interaction.update({ content: '🗑️ تم إلغاء اعتماد النادي.', embeds: [], components: [] }).catch(() => {});
    }

    await interaction.deferUpdate().catch(() => {});

    try {
      const result = await applyClubSetup(interaction.guild, setup);
      pendingSetups.delete(setupId);

      const notes = [];
      if (result.missingIds.length) {
        notes.push(`⚠️ أعضاء غير موجودين في السيرفر: ${result.missingIds.map((id) => `<@${id}>`).join(', ')}`);
      }
      if (result.failedIds.length) {
        notes.push(`⚠️ تعذر إعطاء الرول لـ: ${result.failedIds.map((id) => `<@${id}>`).join(', ')} (تحقق من ترتيب رول البوت)`);
      }

      const doneEmbed = new EmbedBuilder()
        .setColor(CONFIG.THEME_COLOR)
        .setTitle('✅ تم اعتماد النادي بنجاح')
        .setDescription(
          [
            `**النادي:** ${setup.clubName}`,
            `**الرول:** <@&${result.clubRole.id}>`,
            `**الروم الصوتي:** <#${result.voiceChannel.id}>`,
            `**تم إعطاء الرول لـ:** ${result.assignedCount} / ${setup.playerIds.length} لاعب`,
            notes.length ? `\n${notes.join('\n')}` : ''
          ]
            .filter(Boolean)
            .join('\n')
        );

      await interaction.editReply({ embeds: [doneEmbed], components: [] }).catch(() => {});
    } catch (err) {
      await interaction.editReply({
        content: `❌ حدث خطأ أثناء التنفيذ: ${err?.message || 'غير معروف'}`,
        embeds: [],
        components: []
      }).catch(() => {});
    }
  });
}

module.exports = { initClubSetupSystem };

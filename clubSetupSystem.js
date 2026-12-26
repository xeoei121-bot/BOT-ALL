const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  MessageFlags,
  PermissionsBitField,
  StringSelectMenuBuilder,
  UserSelectMenuBuilder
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
  // رابط اللوقو المباشر (يظهر فوق يمين في الإيمبد)
  THUMBNAIL_URL: 'https://www.image2url.com/r2/default/gifs/1798286799297-98d4c1e7-0a72-4acb-9d1f-2cf747a47728.gif',
  THEME_COLOR: 0x1b3b32,
  PENDING_TTL_MS: 10 * 60 * 1000
};

const pendingSetups = new Map();

function isSnowflake(id) {
  return typeof id === 'string' && /^\d{17,20}$/.test(id.trim());
}

function isValidHttpUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function hasAllowedRole(member) {
  if (!member) return false;
  if (member.permissions?.has(PermissionsBitField.Flags.Administrator)) return true;
  if (!CONFIG.ALLOWED_ROLE_IDS.length) return false;
  return member.roles.cache.some((r) => CONFIG.ALLOWED_ROLE_IDS.includes(r.id));
}

function extractUserIds(text) {
  const matches = [...(text || '').matchAll(/<@!?(\d{17,20})>/g)];
  const ids = matches.map((m) => m[1]);
  const rawIds = [...(text || '').matchAll(/\b(\d{17,20})\b/g)].map((m) => m[1]);
  return [...new Set([...ids, ...rawIds])];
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

  const playerIds = extractUserIds(content);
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

function buildPreviewEmbed(setup) {
  const mentionsList = setup.playerIds.length
    ? setup.playerIds.map((id, idx) => `${idx + 1}. <@${id}>`).join('\n')
    : 'لا يوجد';

  const safeMentions =
    mentionsList.length > 1500 ? `${mentionsList.slice(0, 1490)}...` : mentionsList;

  const embed = new EmbedBuilder()
    .setColor(CONFIG.THEME_COLOR)
    .setTitle('معاينة اعتماد النادي')
    .setDescription(
      [
        `**اسم النادي:** ${setup.clubName}`,
        `**عدد اللاعبين المستخرجين:** ${setup.playerIds.length}`,
        `**اللاعبون:**\n${safeMentions}`,
        `**الروم الصوتي:** \`${setup.clubName}\``,
        `**الصلاحيات:** ارقد وامن لا تشيل هم بضيف الصلاحيات للروم وبعطي كل لاعب روله`
      ].join('\n')
    )
    .setFooter({ text: 'Titanium' });

  if (isValidHttpUrl(CONFIG.THUMBNAIL_URL)) {
    embed.setThumbnail(CONFIG.THUMBNAIL_URL.trim());
  }

  return embed;
}

function buildPreviewComponents(setupId, hasPlayers = true) {
  const confirmBtn = new ButtonBuilder()
    .setCustomId(`club_confirm:${setupId}`)
    .setLabel('اعتماد')
    .setStyle(ButtonStyle.Success);

  const addPlayerBtn = new ButtonBuilder()
    .setCustomId(`club_add:${setupId}`)
    .setLabel('إضافة')
    .setStyle(ButtonStyle.Secondary);

  const removePlayerBtn = new ButtonBuilder()
    .setCustomId(`club_remove:${setupId}`)
    .setLabel('حذف')
    .setStyle(ButtonStyle.Secondary)
    .setDisabled(!hasPlayers);

  const cancelBtn = new ButtonBuilder()
    .setCustomId(`club_cancel:${setupId}`)
    .setLabel('إلغاء')
    .setStyle(ButtonStyle.Danger);

  return [new ActionRowBuilder().addComponents(confirmBtn, addPlayerBtn, removePlayerBtn, cancelBtn)];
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

  // 3) إيجاد أو إنشاء الروم الصوتي بنفس اسم النادي فقط (بدون VC)
  const vcName = clubName.slice(0, 100);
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

  // 4) إعطاء رول النادي لجميع اللاعبين المستخرجين والمضافين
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
    const setup = {
      authorId: message.author.id,
      guildId: message.guild.id,
      channelId: message.channel.id,
      clubName,
      playerIds,
      expiresAt: Date.now() + CONFIG.PENDING_TTL_MS
    };
    pendingSetups.set(setupId, setup);

    const previewMsg = await message.reply({
      embeds: [buildPreviewEmbed(setup)],
      components: buildPreviewComponents(setupId, setup.playerIds.length > 0)
    }).catch(() => null);

    if (previewMsg) {
      setup.previewMessageId = previewMsg.id;
    }
  });

  client.on('interactionCreate', async (interaction) => {
    if (!interaction.guild) return;

    // فتح خانة البحث واختيار اللاعبين أو حذفهم
    if (interaction.isButton()) {
      const [action, setupId] = interaction.customId.split(':');
      if (!['club_confirm', 'club_add', 'club_remove', 'club_cancel'].includes(action)) return;

      const setup = pendingSetups.get(setupId);
      if (!setup || Date.now() > setup.expiresAt) {
        pendingSetups.delete(setupId);
        return interaction.reply({
          content: '❌ انتهت صلاحية المعاينة.',
          flags: MessageFlags.Ephemeral
        }).catch(() => {});
      }

      if (setup.authorId !== interaction.user.id && !hasAllowedRole(interaction.member)) {
        return interaction.reply({
          content: '❌ هذه المعاينة ليست لك.',
          flags: MessageFlags.Ephemeral
        }).catch(() => {});
      }

      if (action === 'club_cancel') {
        pendingSetups.delete(setupId);
        return interaction.update({
          content: '🗑️ تم إلغاء اعتماد النادي.',
          embeds: [],
          components: []
        }).catch(() => {});
      }

      if (action === 'club_add') {
        const userSelect = new UserSelectMenuBuilder()
          .setCustomId(`club_add_select:${setupId}`)
          .setPlaceholder('ابحث عن اللاعب أو اختره من القائمة...')
          .setMinValues(1)
          .setMaxValues(10);

        return interaction.reply({
          content: 'اختر اللاعبين لإضافتهم إلى معاينة النادي:',
          components: [new ActionRowBuilder().addComponents(userSelect)],
          flags: MessageFlags.Ephemeral
        }).catch(() => {});
      }

      if (action === 'club_remove') {
        if (!setup.playerIds.length) {
          return interaction.reply({
            content: '❌ لا يوجد لاعبون لحذفهم.',
            flags: MessageFlags.Ephemeral
          }).catch(() => {});
        }

        const sliceIds = setup.playerIds.slice(0, 25);
        const options = [];

        for (const id of sliceIds) {
          const member = await interaction.guild.members.fetch(id).catch(() => null);
          const label = (member?.displayName || member?.user?.username || `مستخدم (${id})`).slice(0, 100);
          options.push({
            label,
            description: `ID: ${id}`,
            value: id
          });
        }

        const removeSelect = new StringSelectMenuBuilder()
          .setCustomId(`club_remove_select:${setupId}`)
          .setPlaceholder('اختر اللاعبين المراد حذفهم من المعاينة...')
          .setMinValues(1)
          .setMaxValues(options.length)
          .addOptions(options);

        return interaction.reply({
          content:
            setup.playerIds.length > 25
              ? 'اختر اللاعبين لحذفهم (يعرض أول 25 لاعب):'
              : 'اختر اللاعبين لحذفهم من معاينة النادي:',
          components: [new ActionRowBuilder().addComponents(removeSelect)],
          flags: MessageFlags.Ephemeral
        }).catch(() => {});
      }

      if (action === 'club_confirm') {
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

          if (isValidHttpUrl(CONFIG.THUMBNAIL_URL)) {
            doneEmbed.setThumbnail(CONFIG.THUMBNAIL_URL.trim());
          }

          await interaction.editReply({ embeds: [doneEmbed], components: [] }).catch(() => {});
        } catch (err) {
          await interaction.editReply({
            content: `❌ حدث خطأ أثناء التنفيذ: ${err?.message || 'غير معروف'}`,
            embeds: [],
            components: []
          }).catch(() => {});
        }
      }
      return;
    }

    // حفظ اللاعبين المختارين من خانة البحث وتحديث المعاينة
    if (interaction.isUserSelectMenu()) {
      const [action, setupId] = interaction.customId.split(':');
      if (action !== 'club_add_select') return;

      const setup = pendingSetups.get(setupId);
      if (!setup || Date.now() > setup.expiresAt) {
        pendingSetups.delete(setupId);
        return interaction.update({
          content: '❌ انتهت صلاحية المعاينة.',
          components: []
        }).catch(() => {});
      }

      const selectedIds = interaction.values || [];
      const beforeCount = setup.playerIds.length;
      setup.playerIds = [...new Set([...setup.playerIds, ...selectedIds])];
      const addedCount = setup.playerIds.length - beforeCount;

      const previewChannel = interaction.guild.channels.cache.get(setup.channelId);
      if (previewChannel && setup.previewMessageId) {
        const previewMsg = await previewChannel.messages.fetch(setup.previewMessageId).catch(() => null);
        if (previewMsg) {
          await previewMsg.edit({
            embeds: [buildPreviewEmbed(setup)],
            components: buildPreviewComponents(setupId, setup.playerIds.length > 0)
          }).catch(() => {});
        }
      }

      await interaction.update({
        content:
          addedCount > 0
            ? `✅ تمت إضافة ${addedCount} لاعب جديد وتحديث المعاينة.`
            : 'ℹ️ اللاعبون المختارون موجودون مسبقاً في القائمة.',
        components: []
      }).catch(() => {});
      return;
    }

    // حذف اللاعبين المختارين وتحديث المعاينة
    if (interaction.isStringSelectMenu()) {
      const [action, setupId] = interaction.customId.split(':');
      if (action !== 'club_remove_select') return;

      const setup = pendingSetups.get(setupId);
      if (!setup || Date.now() > setup.expiresAt) {
        pendingSetups.delete(setupId);
        return interaction.update({
          content: '❌ انتهت صلاحية المعاينة.',
          components: []
        }).catch(() => {});
      }

      const removeSet = new Set(interaction.values || []);
      const beforeCount = setup.playerIds.length;
      setup.playerIds = setup.playerIds.filter((id) => !removeSet.has(id));
      const removedCount = beforeCount - setup.playerIds.length;

      const previewChannel = interaction.guild.channels.cache.get(setup.channelId);
      if (previewChannel && setup.previewMessageId) {
        const previewMsg = await previewChannel.messages.fetch(setup.previewMessageId).catch(() => null);
        if (previewMsg) {
          await previewMsg.edit({
            embeds: [buildPreviewEmbed(setup)],
            components: buildPreviewComponents(setupId, setup.playerIds.length > 0)
          }).catch(() => {});
        }
      }

      await interaction.update({
        content:
          removedCount > 0
            ? `🗑️ تم حذف ${removedCount} لاعب من المعاينة.`
            : 'ℹ️ لم يتم حذف أي لاعب.',
        components: []
      }).catch(() => {});
    }
  });
}

module.exports = { initClubSetupSystem };

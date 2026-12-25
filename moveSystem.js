const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  ModalBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  PermissionsBitField
} = require('discord.js');

const EPHEMERAL_FLAG = 64;
const PAGE_SIZE = 25;

// روم تشغيل لوحة النقل فقط (اتركه '' للسماح بأي روم)
const MOVE_PANEL_CHANNEL_ID = '1495466678136606942';

// روم إرسال لوق النقل فقط (مختلف عن روم اللوحة)
const MOVE_LOG_CHANNEL_ID = '1569806154098409512';

// ضع آيدي روم التقسيمة الثابت هنا
const DIVISION_VOICE_CHANNEL_ID = '1359226687216418856';

// ضع آيدي روم الانتظار هنا
const WAITING_VOICE_CHANNEL_ID = '1359281333205074138';

// ضع آيديات رومات Tim 1 إلى Tim 10 هنا
const TARGET_VOICE_ROOMS = [
  { label: 'Tim 1', id: '1359280052109443173' },
  { label: 'Tim 2', id: '1359280380599079022' },
  { label: 'Tim 3', id: '1359280446952833095' },
  { label: 'Tim 4', id: '1359280489923477754' },
  { label: 'Tim 5', id: '1359280772707651684' },
  { label: 'Tim 6', id: '1359280733650288723' },
  { label: 'Tim 7', id: '1494687589616320654' },
  { label: 'Tim 8', id: '1494687636273762546' },
  { label: 'Tim 9', id: '1565207342713143337' },
  { label: 'Tim 10', id: '1565207398355042416' }
];

const CONFIG = {
  STAFF_ROLE_ID: '1495462892026200104'
};

function isSnowflake(id) {
  return typeof id === 'string' && /^\d{17,20}$/.test(id.trim());
}

function getTargetLabel(guild, channelId) {
  if (channelId === DIVISION_VOICE_CHANNEL_ID) return 'التقسيمة';
  if (channelId === WAITING_VOICE_CHANNEL_ID) return 'الانتظار';
  const found = TARGET_VOICE_ROOMS.find((r) => r.id === channelId);
  if (found) return found.label;
  const ch = guild?.channels?.cache?.get(channelId);
  return ch ? `<#${channelId}>` : channelId || 'غير محدد';
}

async function sendMoveLog(guild, { executorId, sourceLabel, targetLabel, movedCount, totalCount, movedNames }) {
  if (!isSnowflake(MOVE_LOG_CHANNEL_ID)) return;
  const logChannel = await guild.channels.fetch(MOVE_LOG_CHANNEL_ID).catch(() => null);
  if (!logChannel || !logChannel.isTextBased()) return;

  const listText = movedNames.length
    ? movedNames.slice(0, 25).join('\n') +
      (movedNames.length > 25 ? `\n... و${movedNames.length - 25} آخرين` : '')
    : 'لا يوجد أعضاء منقولون.';

  const embed = new EmbedBuilder()
    .setTitle('📋 لوق نقل الأعضاء')
    .setColor(movedCount > 0 ? 0x2ecc71 : 0xe67e22)
    .addFields(
      { name: 'المنفّذ', value: `<@${executorId}>`, inline: true },
      { name: 'من', value: sourceLabel, inline: true },
      { name: 'إلى', value: targetLabel, inline: true },
      { name: 'النتيجة', value: `${movedCount} / ${totalCount}`, inline: true }
    )
    .setDescription(listText)
    .setTimestamp();

  await logChannel.send({ embeds: [embed] }).catch(() => {});
}

function getSourceOptions() {
  const list = [];
  if (isSnowflake(DIVISION_VOICE_CHANNEL_ID)) {
    list.push({ label: 'من: التقسيمة', value: DIVISION_VOICE_CHANNEL_ID });
  }
  if (isSnowflake(WAITING_VOICE_CHANNEL_ID)) {
    list.push({ label: 'من: الانتظار', value: WAITING_VOICE_CHANNEL_ID });
  }
  return list;
}

function getTargetOptions(sourceChannelId) {
  const rooms = [];

  if (
    isSnowflake(WAITING_VOICE_CHANNEL_ID) &&
    sourceChannelId === WAITING_VOICE_CHANNEL_ID &&
    isSnowflake(DIVISION_VOICE_CHANNEL_ID)
  ) {
    rooms.push({ label: 'التقسيمة', id: DIVISION_VOICE_CHANNEL_ID });
  }

  for (const r of TARGET_VOICE_ROOMS) {
    if (!isSnowflake(r.id)) continue;
    if (r.id === sourceChannelId) continue;
    rooms.push({ label: r.label, id: r.id });
  }

  if (
    isSnowflake(DIVISION_VOICE_CHANNEL_ID) &&
    sourceChannelId === DIVISION_VOICE_CHANNEL_ID &&
    isSnowflake(WAITING_VOICE_CHANNEL_ID)
  ) {
    rooms.push({ label: 'الانتظار', id: WAITING_VOICE_CHANNEL_ID });
  }

  return rooms.slice(0, 25);
}

function cleanSortName(member) {
  const raw = member.displayName || member.user.username || '';
  return raw.replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().toLowerCase();
}

function hasMovePermission(member) {
  if (!member) return false;
  if (member.permissions?.has?.(PermissionsBitField.Flags.Administrator)) return true;
  if (member.permissions?.has?.(PermissionsBitField.Flags.MoveMembers)) return true;
  if (CONFIG.STAFF_ROLE_ID && member.roles?.cache?.has(CONFIG.STAFF_ROLE_ID)) return true;
  return false;
}

function getRoomMembers(guild, voiceChannelId) {
  if (!guild || !voiceChannelId) return [];
  const channel = guild.channels.cache.get(voiceChannelId);
  if (!channel || !channel.isVoiceBased()) return [];

  return [...channel.members.values()].sort((a, b) =>
    cleanSortName(a).localeCompare(cleanSortName(b), 'ar')
  );
}

function getFilteredMembers(session, guild) {
  const all = getRoomMembers(guild, session.sourceChannelId);
  if (!session.filterQuery) return all;

  const q = session.filterQuery.toLowerCase();
  return all.filter((m) => {
    const display = (m.displayName || '').toLowerCase();
    const user = (m.user?.username || '').toLowerCase();
    return display.includes(q) || user.includes(q) || m.id.includes(q);
  });
}

function getSourceLabel(sourceChannelId) {
  if (sourceChannelId === DIVISION_VOICE_CHANNEL_ID) return 'التقسيمة';
  if (sourceChannelId === WAITING_VOICE_CHANNEL_ID) return 'الانتظار';
  return sourceChannelId ? `<#${sourceChannelId}>` : 'غير محدد';
}

function buildMoveEmbed(session, guild) {
  const allMembers = getRoomMembers(guild, session.sourceChannelId);
  const filtered = getFilteredMembers(session, guild);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  session.page = Math.min(Math.max(0, session.page), totalPages - 1);

  const selectedNames = [...session.selectedIds]
    .map((id) => guild.members.cache.get(id)?.displayName || id)
    .slice(0, 15);

  const lines = [
    `**المصدر الحالي:** ${getSourceLabel(session.sourceChannelId)}`,
    `**العدد الحالي في الروم:** ${allMembers.length}`,
    `**المحددون حالياً:** ${session.selectedIds.size}`,
    selectedNames.length
      ? selectedNames.map((n, i) => `${i + 1}. ${n}`).join('\n') +
        (session.selectedIds.size > 15 ? `\n... و${session.selectedIds.size - 15} آخرين` : '')
      : 'لم يتم تحديد أعضاء بعد.',
    `**الصفحة:** ${session.page + 1} / ${totalPages}`
  ];

  if (session.filterQuery) {
    lines.push(`**الفلتر:** \`${session.filterQuery}\` (${filtered.length})`);
  }

  return new EmbedBuilder()
    .setTitle('نقل أعضاء التقسيمة الصوتي')
    .setColor(0x5865f2)
    .setDescription(lines.join('\n'))
    .setTimestamp();
}

function buildMoveComponents(session, guild) {
  const sourceOptions = getSourceOptions();
  const sourceSelect = new StringSelectMenuBuilder()
    .setCustomId(`msrc:${session.id}`)
    .setPlaceholder('اختر من وين تسحب (التقسيمة / الانتظار)')
    .addOptions(
      (sourceOptions.length
        ? sourceOptions
        : [{ label: 'اضبط آيدي التقسيمة والانتظار أولاً', value: 'none' }]
      ).map((r) => ({
        label: r.label,
        value: r.value,
        default: session.sourceChannelId === r.value
      }))
    );

  const filtered = getFilteredMembers(session, guild);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const start = session.page * PAGE_SIZE;
  const pageMembers = filtered.slice(start, start + PAGE_SIZE);

  const memberOptions = pageMembers.length
    ? pageMembers.map((m) => ({
        label: (m.displayName || m.user.username).slice(0, 100),
        value: m.id,
        default: session.selectedIds.has(m.id)
      }))
    : [{ label: 'لا يوجد أعضاء مطابقون', value: 'none', default: false }];

  const memberSelect = new StringSelectMenuBuilder()
    .setCustomId(`msel:${session.id}`)
    .setPlaceholder('اختر لاعب أو أكثر')
    .setMinValues(0)
    .setMaxValues(Math.max(1, memberOptions.length))
    .setDisabled(pageMembers.length === 0)
    .addOptions(memberOptions);

  const targetRooms = getTargetOptions(session.sourceChannelId);
  if (session.targetRoomId && !targetRooms.some((r) => r.id === session.targetRoomId)) {
    session.targetRoomId = null;
  }

  const roomSelect = new StringSelectMenuBuilder()
    .setCustomId(`mroom:${session.id}`)
    .setPlaceholder(
      session.sourceChannelId === WAITING_VOICE_CHANNEL_ID
        ? 'اختر الوجهة (التقسيمة أو Tim 1 - Tim 10)'
        : 'اختر روم التيم للنقل'
    )
    .addOptions(
      (targetRooms.length ? targetRooms : [{ label: 'اضبط آيديات الرومات أولاً', value: 'none' }]).map((r) => ({
        label: r.label,
        value: r.id,
        default: session.targetRoomId === r.id
      }))
    );

  const navRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`mbtn:prev:${session.id}`)
      .setLabel('السابق')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(session.page <= 0),
    new ButtonBuilder()
      .setCustomId(`mbtn:next:${session.id}`)
      .setLabel('التالي')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(session.page >= totalPages - 1),
    new ButtonBuilder()
      .setCustomId(`mbtn:selpage:${session.id}`)
      .setLabel('تحديد الصفحة')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(pageMembers.length === 0),
    new ButtonBuilder()
      .setCustomId(`mbtn:clear:${session.id}`)
      .setLabel('إلغاء التحديد')
      .setStyle(ButtonStyle.Danger)
      .setDisabled(session.selectedIds.size === 0)
  );

  const actionRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`mbtn:search:${session.id}`)
      .setLabel('بحث / فلترة')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`mbtn:reset:${session.id}`)
      .setLabel('مسح الفلتر')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(!session.filterQuery),
    new ButtonBuilder()
      .setCustomId(`mbtn:refresh:${session.id}`)
      .setLabel('تحديث الأسماء')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`mbtn:exec:${session.id}`)
      .setLabel(`نقل المحددين (${session.selectedIds.size})`)
      .setStyle(ButtonStyle.Success)
      .setDisabled(session.selectedIds.size === 0 || !session.targetRoomId)
  );

  return [
    new ActionRowBuilder().addComponents(sourceSelect),
    new ActionRowBuilder().addComponents(memberSelect),
    new ActionRowBuilder().addComponents(roomSelect),
    navRow,
    actionRow
  ];
}

function initMoveSystem(client) {
  if (client.__moveSystemInitialized) return;
  client.__moveSystemInitialized = true;

  const sessions = new Map();

  client.on('messageCreate', async (message) => {
    if (message.author.bot || !message.guild) return;

    const content = message.content.trim();
    const lower = content.toLowerCase();

    if (lower.startsWith('!move ')) {
      if (isSnowflake(MOVE_PANEL_CHANNEL_ID) && message.channel.id !== MOVE_PANEL_CHANNEL_ID) return;

      const member =
        message.member || (await message.guild.members.fetch(message.author.id).catch(() => null));
      if (!hasMovePermission(member)) {
        return message.reply({ content: '❌ ليس لديك صلاحية النقل.' }).catch(() => {});
      }

      const mentions = [...message.mentions.members.values()];
      const allTargets = [
        ...(isSnowflake(DIVISION_VOICE_CHANNEL_ID)
          ? [{ label: 'التقسيمة', id: DIVISION_VOICE_CHANNEL_ID }]
          : []),
        ...TARGET_VOICE_ROOMS
      ];
      const roomMatch = allTargets.find((r) =>
        new RegExp(`\\b${r.label.replace(/\s+/g, '\\s*')}\\b`, 'i').test(content)
      );

      if (!mentions.length || !roomMatch || !isSnowflake(roomMatch.id)) {
        return message
          .reply({ content: '❌ الاستخدام: `!move @عضو1 @عضو2 التقسيمة` أو `Tim 1`' })
          .catch(() => {});
      }

      let moved = 0;
      const movedNames = [];
      const sourceLabels = new Set();

      for (const m of mentions) {
        const prevChannelId = m.voice?.channelId;
        if (!prevChannelId) continue;
        const ok = await m.voice
          .setChannel(roomMatch.id)
          .then(() => true)
          .catch(() => false);
        if (ok) {
          moved++;
          movedNames.push(`<@${m.id}>`);
          sourceLabels.add(getSourceLabel(prevChannelId));
        }
      }

      await sendMoveLog(message.guild, {
        executorId: message.author.id,
        sourceLabel: sourceLabels.size ? [...sourceLabels].join('، ') : 'غير محدد',
        targetLabel: roomMatch.label,
        movedCount: moved,
        totalCount: mentions.length,
        movedNames
      });

      return message
        .reply({ content: `✅ تم نقل ${moved} من ${mentions.length} إلى **${roomMatch.label}**.` })
        .catch(() => {});
    }

    if (lower !== '!movepanel' && lower !== '!move') return;

    if (isSnowflake(MOVE_PANEL_CHANNEL_ID) && message.channel.id !== MOVE_PANEL_CHANNEL_ID) return;

    const member =
      message.member || (await message.guild.members.fetch(message.author.id).catch(() => null));
    if (!hasMovePermission(member)) {
      return message.reply({ content: '❌ ليس لديك صلاحية النقل.' }).catch(() => {});
    }

    const defaultSource =
      (isSnowflake(DIVISION_VOICE_CHANNEL_ID) && DIVISION_VOICE_CHANNEL_ID) ||
      (isSnowflake(WAITING_VOICE_CHANNEL_ID) && WAITING_VOICE_CHANNEL_ID) ||
      member?.voice?.channelId;

    if (!defaultSource) {
      return message
        .reply({ content: '❌ حدد DIVISION_VOICE_CHANNEL_ID أو WAITING_VOICE_CHANNEL_ID.' })
        .catch(() => {});
    }

    await message.guild.members.fetch().catch(() => null);

    const sessionId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const session = {
      id: sessionId,
      ownerId: message.author.id,
      guildId: message.guild.id,
      sourceChannelId: defaultSource,
      targetRoomId: null,
      selectedIds: new Set(),
      filterQuery: '',
      page: 0
    };
    sessions.set(sessionId, session);

    await message
      .reply({
        embeds: [buildMoveEmbed(session, message.guild)],
        components: buildMoveComponents(session, message.guild),
        flags: EPHEMERAL_FLAG
      })
      .catch(() => {});
  });

  client.on('interactionCreate', async (interaction) => {
    if (!interaction.guild) return;

    if (interaction.isStringSelectMenu()) {
      const [prefix, sessionId] = interaction.customId.split(':');
      if (prefix !== 'msrc' && prefix !== 'msel' && prefix !== 'mroom') return;

      const session = sessions.get(sessionId);
      if (!session) {
        return interaction.reply({ content: '❌ انتهت الجلسة، أعد فتح اللوحة.', flags: EPHEMERAL_FLAG });
      }

      if (prefix === 'msrc') {
        const chosen = interaction.values[0];
        if (chosen && chosen !== 'none') {
          session.sourceChannelId = chosen;
          session.selectedIds.clear();
          session.targetRoomId = null;
          session.page = 0;
        }
      } else if (prefix === 'msel') {
        const filtered = getFilteredMembers(session, interaction.guild);
        const start = session.page * PAGE_SIZE;
        const pageIds = new Set(filtered.slice(start, start + PAGE_SIZE).map((m) => m.id));

        for (const id of pageIds) session.selectedIds.delete(id);
        for (const val of interaction.values) {
          if (val !== 'none') session.selectedIds.add(val);
        }
      } else if (prefix === 'mroom') {
        const chosen = interaction.values[0];
        session.targetRoomId = chosen && chosen !== 'none' ? chosen : null;
      }

      return interaction.update({
        embeds: [buildMoveEmbed(session, interaction.guild)],
        components: buildMoveComponents(session, interaction.guild)
      });
    }

    if (interaction.isButton()) {
      const [prefix, action, sessionId] = interaction.customId.split(':');
      if (prefix !== 'mbtn') return;

      const session = sessions.get(sessionId);
      if (!session) {
        return interaction.reply({ content: '❌ انتهت الجلسة، أعد فتح اللوحة.', flags: EPHEMERAL_FLAG });
      }

      if (action === 'search') {
        const modal = new ModalBuilder()
          .setCustomId(`mmodal:${sessionId}`)
          .setTitle('فلترة أعضاء الروم');

        const input = new TextInputBuilder()
          .setCustomId('query')
          .setLabel('اكتب جزءاً من الاسم أو الكلان (مثل cb)')
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
          .setValue(session.filterQuery || '');

        modal.addComponents(new ActionRowBuilder().addComponents(input));
        return interaction.showModal(modal);
      }

      if (action === 'reset') {
        session.filterQuery = '';
        session.page = 0;
      } else if (action === 'prev') {
        session.page = Math.max(0, session.page - 1);
      } else if (action === 'next') {
        session.page += 1;
      } else if (action === 'selpage') {
        const filtered = getFilteredMembers(session, interaction.guild);
        const start = session.page * PAGE_SIZE;
        for (const m of filtered.slice(start, start + PAGE_SIZE)) {
          session.selectedIds.add(m.id);
        }
      } else if (action === 'clear') {
        session.selectedIds.clear();
      } else if (action === 'refresh') {
        await interaction.guild.members.fetch().catch(() => null);
      } else if (action === 'exec') {
        if (!session.targetRoomId) {
          return interaction.reply({ content: '❌ اختر روم الوجهة أولاً.', flags: EPHEMERAL_FLAG });
        }

        await interaction.deferUpdate();
        const totalCount = session.selectedIds.size;
        let moved = 0;
        const movedNames = [];

        for (const userId of [...session.selectedIds]) {
          const member = await interaction.guild.members.fetch(userId).catch(() => null);
          if (!member?.voice?.channelId) continue;
          const ok = await member.voice
            .setChannel(session.targetRoomId)
            .then(() => true)
            .catch(() => false);
          if (ok) {
            moved++;
            movedNames.push(`<@${userId}>`);
            session.selectedIds.delete(userId);
          }
        }

        await sendMoveLog(interaction.guild, {
          executorId: interaction.user.id,
          sourceLabel: getSourceLabel(session.sourceChannelId),
          targetLabel: getTargetLabel(interaction.guild, session.targetRoomId),
          movedCount: moved,
          totalCount,
          movedNames
        });

        await interaction.editReply({
          embeds: [buildMoveEmbed(session, interaction.guild)],
          components: buildMoveComponents(session, interaction.guild)
        });
        await interaction
          .followUp({ content: `✅ تم نقل ${moved} عضو بنجاح.`, flags: EPHEMERAL_FLAG })
          .catch(() => {});
        return;
      }

      return interaction.update({
        embeds: [buildMoveEmbed(session, interaction.guild)],
        components: buildMoveComponents(session, interaction.guild)
      });
    }

    if (interaction.isModalSubmit()) {
      const [prefix, sessionId] = interaction.customId.split(':');
      if (prefix !== 'mmodal') return;

      const session = sessions.get(sessionId);
      if (!session) {
        return interaction.reply({ content: '❌ انتهت الجلسة، أعد فتح اللوحة.', flags: EPHEMERAL_FLAG });
      }

      session.filterQuery = interaction.fields.getTextInputValue('query').trim();
      session.page = 0;

      return interaction.update({
        embeds: [buildMoveEmbed(session, interaction.guild)],
        components: buildMoveComponents(session, interaction.guild)
      });
    }
  });
}

module.exports = { initMoveSystem };

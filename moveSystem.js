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

function buildMoveEmbed(session, guild) {
  const allMembers = getRoomMembers(guild, session.sourceChannelId);
  const filtered = getFilteredMembers(session, guild);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  session.page = Math.min(Math.max(0, session.page), totalPages - 1);

  const selectedNames = [...session.selectedIds]
    .map((id) => guild.members.cache.get(id)?.displayName || id)
    .slice(0, 15);

  return new EmbedBuilder()
    .setTitle('🔀 نقل أعضاء التقسيمة الصوتي')
    .setColor(0x5865F2)
    .addFields(
      { name: 'الروم المصدر', value: session.sourceChannelId ? `<#${session.sourceChannelId}>` : 'غير محدد', inline: true },
      { name: 'العدد الحالي في الروم', value: `${allMembers.length}`, inline: true },
      { name: 'النتائج بعد الفلتر', value: `${filtered.length}`, inline: true },
      { name: 'المحددين حالياً', value: `${session.selectedIds.size}`, inline: true },
      { name: 'الصفحة', value: `${session.page + 1} / ${totalPages}`, inline: true },
      { name: 'الفلتر الحالي', value: session.filterQuery ? `\`${session.filterQuery}\`` : 'بدون فلتر', inline: true }
    )
    .setDescription(
      selectedNames.length
        ? `**المحددون:**\n${selectedNames.map((n, i) => `${i + 1}. ${n}`).join('\n')}${session.selectedIds.size > 15 ? `\n... و${session.selectedIds.size - 15} آخرين` : ''}`
        : 'لم يتم تحديد أعضاء بعد.'
    )
    .setTimestamp();
}

function buildMoveComponents(session, guild) {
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
    : [{ label: 'لا يوجد أعضاء مطابقون للفلتر', value: 'none', default: false }];

  const memberSelect = new StringSelectMenuBuilder()
    .setCustomId(`move_select_${session.id}`)
    .setPlaceholder('اختر لاعب أو أكثر')
    .setMinValues(0)
    .setMaxValues(Math.max(1, memberOptions.length))
    .setDisabled(pageMembers.length === 0)
    .addOptions(memberOptions);

  const validRooms = TARGET_VOICE_ROOMS.filter((r) => /^\d{17,20}$/.test(r.id));
  const roomSelect = new StringSelectMenuBuilder()
    .setCustomId(`move_room_${session.id}`)
    .setPlaceholder('اختر روم التيم للنقل')
    .addOptions(
      (validRooms.length ? validRooms : [{ label: 'اضبط آيديات الرومات أولاً', value: 'none' }]).map((r) => ({
        label: r.label,
        value: r.id,
        default: session.targetRoomId === r.id
      }))
    );

  const navRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`move_prev_${session.id}`)
      .setLabel('السابق')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(session.page <= 0),
    new ButtonBuilder()
      .setCustomId(`move_next_${session.id}`)
      .setLabel('التالي')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(session.page >= totalPages - 1),
    new ButtonBuilder()
      .setCustomId(`move_select_page_${session.id}`)
      .setLabel('تحديد الصفحة')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(pageMembers.length === 0),
    new ButtonBuilder()
      .setCustomId(`move_clear_${session.id}`)
      .setLabel('إلغاء التحديد')
      .setStyle(ButtonStyle.Danger)
      .setDisabled(session.selectedIds.size === 0)
  );

  const actionRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`move_search_${session.id}`)
      .setLabel('بحث / فلترة')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`move_reset_filter_${session.id}`)
      .setLabel('مسح الفلتر')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(!session.filterQuery),
    new ButtonBuilder()
      .setCustomId(`move_refresh_${session.id}`)
      .setLabel('تحديث الأسماء')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`move_exec_${session.id}`)
      .setLabel(`نقل المحددين (${session.selectedIds.size})`)
      .setStyle(ButtonStyle.Success)
      .setDisabled(session.selectedIds.size === 0 || !session.targetRoomId)
  );

  return [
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

    // نقل سريع بالمنشن: !move @user1 @user2 Tim 3
    if (lower.startsWith('!move ')) {
      const member = message.member || (await message.guild.members.fetch(message.author.id).catch(() => null));
      if (!hasMovePermission(member)) {
        return message.reply({ content: '❌ ليس لديك صلاحية النقل.' }).catch(() => {});
      }

      const mentions = [...message.mentions.members.values()];
      const roomMatch = TARGET_VOICE_ROOMS.find((r) =>
        new RegExp(`\\b${r.label.replace(/\s+/g, '\\s*')}\\b`, 'i').test(content)
      );

      if (!mentions.length || !roomMatch || !/^\d{17,20}$/.test(roomMatch.id)) {
        return message.reply({ content: '❌ الاستخدام: `!move @عضو1 @عضو2 Tim 1`' }).catch(() => {});
      }

      let moved = 0;
      for (const m of mentions) {
        if (!m.voice?.channelId) continue;
        const ok = await m.voice.setChannel(roomMatch.id).then(() => true).catch(() => false);
        if (ok) moved++;
      }

      return message.reply({ content: `✅ تم نقل ${moved} من ${mentions.length} إلى **${roomMatch.label}**.` }).catch(() => {});
    }

    if (lower !== '!movepanel' && lower !== '!move') return;

    const member = message.member || (await message.guild.members.fetch(message.author.id).catch(() => null));
    if (!hasMovePermission(member)) {
      return message.reply({ content: '❌ ليس لديك صلاحية النقل.' }).catch(() => {});
    }

    const sourceChannelId = member?.voice?.channelId;
    if (!sourceChannelId) {
      return message.reply({ content: '❌ ادخل الروم الصوتي الذي تريد النقل منه أولاً.' }).catch(() => {});
    }

    await message.guild.members.fetch().catch(() => null);

    const sessionId = `${message.author.id}_${Date.now()}`;
    const session = {
      id: sessionId,
      ownerId: message.author.id,
      guildId: message.guild.id,
      sourceChannelId,
      targetRoomId: null,
      selectedIds: new Set(),
      filterQuery: '',
      page: 0
    };
    sessions.set(sessionId, session);

    await message.reply({
      embeds: [buildMoveEmbed(session, message.guild)],
      components: buildMoveComponents(session, message.guild),
      flags: EPHEMERAL_FLAG
    }).catch(() => {});
  });

  client.on('interactionCreate', async (interaction) => {
    if (!interaction.guild) return;

    if (interaction.isStringSelectMenu() && interaction.customId.startsWith('move_')) {
      const parts = interaction.customId.split('_');
      const kind = parts[1];
      const sessionId = parts.slice(2).join('_');
      const session = sessions.get(sessionId);
      if (!session) {
        return interaction.reply({ content: '❌ انتهت الجلسة، أعد فتح اللوحة.', flags: EPHEMERAL_FLAG });
      }

      if (kind === 'select') {
        const filtered = getFilteredMembers(session, interaction.guild);
        const start = session.page * PAGE_SIZE;
        const pageIds = new Set(filtered.slice(start, start + PAGE_SIZE).map((m) => m.id));

        for (const id of pageIds) session.selectedIds.delete(id);
        for (const val of interaction.values) {
          if (val !== 'none') session.selectedIds.add(val);
        }
      } else if (kind === 'room') {
        const chosen = interaction.values[0];
        session.targetRoomId = chosen && chosen !== 'none' ? chosen : null;
      }

      return interaction.update({
        embeds: [buildMoveEmbed(session, interaction.guild)],
        components: buildMoveComponents(session, interaction.guild)
      });
    }

    if (interaction.isButton() && interaction.customId.startsWith('move_')) {
      const parts = interaction.customId.split('_');
      const action = parts.slice(1, -1).join('_');
      const sessionId = parts[parts.length - 1];
      const session = sessions.get(sessionId);
      if (!session) {
        return interaction.reply({ content: '❌ انتهت الجلسة، أعد فتح اللوحة.', flags: EPHEMERAL_FLAG });
      }

      if (action === 'search') {
        const modal = new ModalBuilder()
          .setCustomId(`move_search_modal_${sessionId}`)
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

      if (action === 'reset_filter') {
        session.filterQuery = '';
        session.page = 0;
      } else if (action === 'prev') {
        session.page = Math.max(0, session.page - 1);
      } else if (action === 'next') {
        session.page += 1;
      } else if (action === 'select_page') {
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
          return interaction.reply({ content: '❌ اختر روم التيم أولاً.', flags: EPHEMERAL_FLAG });
        }

        await interaction.deferUpdate();
        let moved = 0;
        for (const userId of [...session.selectedIds]) {
          const member = await interaction.guild.members.fetch(userId).catch(() => null);
          if (!member?.voice?.channelId) continue;
          const ok = await member.voice.setChannel(session.targetRoomId).then(() => true).catch(() => false);
          if (ok) {
            moved++;
            session.selectedIds.delete(userId);
          }
        }

        await interaction.editReply({
          embeds: [buildMoveEmbed(session, interaction.guild)],
          components: buildMoveComponents(session, interaction.guild)
        });
        await interaction.followUp({ content: `✅ تم نقل ${moved} عضو بنجاح.`, flags: EPHEMERAL_FLAG }).catch(() => {});
        return;
      }

      return interaction.update({
        embeds: [buildMoveEmbed(session, interaction.guild)],
        components: buildMoveComponents(session, interaction.guild)
      });
    }

    if (interaction.isModalSubmit() && interaction.customId.startsWith('move_search_modal_')) {
      const sessionId = interaction.customId.replace('move_search_modal_', '');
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

const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  EmbedBuilder,
  MessageFlags
} = require('discord.js');

const MOVE_COMMAND_CHANNEL_ID = '1495466678136606942';
const MOVE_ROLE_ID = '1360011347768774796';
const DIVISION_VOICE_ID = '1359226687216418856';
const LOG_CHANNEL_ID = '1472196702331998208'; // لوق السحب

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

const sessions = new Map();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function sendMoveLog(client, payload) {
  try {
    const logChannel = await client.channels.fetch(LOG_CHANNEL_ID);
    if (!logChannel || !logChannel.isTextBased()) return;

    const embed = new EmbedBuilder()
      .setColor(0x2b2d31)
      .setTitle('🔊 لوق سحب ونقل الأعضاء')
      .addFields(
        { name: 'المنفّذ', value: `<@${payload.executorId}>`, inline: true },
        { name: 'العدد المنقول', value: `${payload.movedCount}`, inline: true },
        { name: 'الروم المنقول له', value: `**${payload.targetName}**`, inline: true },
        { name: 'الروم المصدر', value: `<#${DIVISION_VOICE_ID}>`, inline: true },
        {
          name: 'الأعضاء المنقولون',
          value: payload.movedMentions.length ? payload.movedMentions.join('، ').slice(0, 1024) : 'لا يوجد',
          inline: false
        }
      )
      .setFooter({ text: '39F' })
      .setTimestamp();

    await logChannel.send({ embeds: [embed] });
  } catch (err) {
    console.error('[moveSystem] Log error:', err.message);
  }
}

async function getDivisionMembers(guild) {
  const voiceChannel = await guild.channels.fetch(DIVISION_VOICE_ID).catch(() => null);
  if (!voiceChannel || !voiceChannel.isVoiceBased()) return [];

  return Array.from(voiceChannel.members.values()).sort((a, b) =>
    a.displayName.localeCompare(b.displayName, 'ar')
  );
}

function buildMovePanel(session) {
  const totalMembers = session.members.length;
  const totalPages = Math.max(1, Math.ceil(totalMembers / PAGE_SIZE));
  session.page = Math.max(0, Math.min(session.page, totalPages - 1));

  const start = session.page * PAGE_SIZE;
  const pageMembers = session.members.slice(start, start + PAGE_SIZE);

  const selectedNames = Array.from(session.selectedIds)
    .slice(0, 15)
    .map((id) => `<@${id}>`);

  const embed = new EmbedBuilder()
    .setColor(0x2b2d31)
    .setTitle('نقل أعضاء التقسيمة الصوتي')
    .setDescription(
      [
        `العدد الحالي في الروم: **${totalMembers}**`,
        `المحددون حالياً: **${session.selectedIds.size}**`,
        selectedNames.length ? `الأسماء المحددة: ${selectedNames.join('، ')}` : 'لم يتم تحديد أعضاء بعد.',
        `الصفحة: **${session.page + 1} / ${totalPages}**`
      ].join('\n')
    )
    .setTimestamp();

  const components = [];

  if (pageMembers.length > 0) {
    const selectMenu = new StringSelectMenuBuilder()
      .setCustomId(`move_select_${session.id}`)
      .setPlaceholder('اختر لاعب أو أكثر')
      .setMinValues(1)
      .setMaxValues(pageMembers.length)
      .addOptions(
        pageMembers.map((member) => ({
          label: member.displayName.slice(0, 100),
          value: member.id,
          default: session.selectedIds.has(member.id)
        }))
      );

    components.push(new ActionRowBuilder().addComponents(selectMenu));
  }

  const navRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`move_prev_${session.id}`)
      .setLabel('السابق')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(session.page === 0),
    new ButtonBuilder()
      .setCustomId(`move_next_${session.id}`)
      .setLabel('التالي')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(session.page >= totalPages - 1),
    new ButtonBuilder()
      .setCustomId(`move_all_${session.id}`)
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
      .setCustomId(`move_refresh_${session.id}`)
      .setLabel('تحديث الأسماء')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`move_confirm_${session.id}`)
      .setLabel(`نقل المحددين (${session.selectedIds.size})`)
      .setStyle(ButtonStyle.Success)
      .setDisabled(session.selectedIds.size === 0)
  );

  components.push(navRow, actionRow);

  return { embeds: [embed], components };
}

function buildTargetRoomPanel(session) {
  const embed = new EmbedBuilder()
    .setColor(0x2b2d31)
    .setTitle('اختيار روم النقل الصوتي')
    .setDescription(
      `تم تحديد **${session.selectedIds.size}** عضو. اختر روم واحد من **Tim 1 - Tim 8** لنقلهم جميعاً:`
    )
    .setTimestamp();

  const roomMenu = new StringSelectMenuBuilder()
    .setCustomId(`move_target_${session.id}`)
    .setPlaceholder('اختر روم Tim 1 - Tim 8')
    .setMinValues(1)
    .setMaxValues(1)
    .addOptions(
      TARGET_VOICE_ROOMS.map((room) => ({
        label: room.label,
        value: room.id
      }))
    );

  return {
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(roomMenu)]
  };
}

function initMoveSystem(client) {
  client.on('messageCreate', async (message) => {
    if (message.author.bot || !message.guild) return;
    if (message.channel.id !== MOVE_COMMAND_CHANNEL_ID) return;
    if (!message.member?.roles?.cache?.has(MOVE_ROLE_ID)) return;

    if (message.content.trim().toLowerCase() === '!move') {
      const members = await getDivisionMembers(message.guild);
      const sessionId = `${message.author.id}_${Date.now()}`;

      const session = {
        id: sessionId,
        ownerId: message.author.id,
        guildId: message.guild.id,
        page: 0,
        members,
        selectedIds: new Set()
      };

      sessions.set(sessionId, session);
      await message.reply(buildMovePanel(session));
    }
  });

  client.on('interactionCreate', async (interaction) => {
    if (!interaction.isStringSelectMenu() && !interaction.isButton()) return;

    const parts = interaction.customId.split('_');
    if (parts[0] !== 'move') return;

    const action = parts[1];
    const sessionId = parts.slice(2).join('_');
    const session = sessions.get(sessionId);

    if (!session) {
      return interaction.reply({
        content: 'انتهت الجلسة، أعد كتابة `!move`.',
        flags: MessageFlags.Ephemeral
      });
    }

    if (interaction.user.id !== session.ownerId) {
      return interaction.reply({
        content: 'هذه القائمة خاصة بمن فتح الأمر.',
        flags: MessageFlags.Ephemeral
      });
    }

    if (action === 'select') {
      const currentPageIds = new Set(
        session.members
          .slice(session.page * PAGE_SIZE, (session.page + 1) * PAGE_SIZE)
          .map((m) => m.id)
      );

      for (const id of currentPageIds) {
        session.selectedIds.delete(id);
      }
      for (const id of interaction.values) {
        session.selectedIds.add(id);
      }

      return interaction.update(buildMovePanel(session));
    }

    if (action === 'all') {
      const pageMembers = session.members.slice(
        session.page * PAGE_SIZE,
        (session.page + 1) * PAGE_SIZE
      );
      for (const m of pageMembers) {
        session.selectedIds.add(m.id);
      }
      return interaction.update(buildMovePanel(session));
    }

    if (action === 'clear') {
      session.selectedIds.clear();
      return interaction.update(buildMovePanel(session));
    }

    if (action === 'prev') {
      session.page = Math.max(0, session.page - 1);
      return interaction.update(buildMovePanel(session));
    }

    if (action === 'next') {
      const totalPages = Math.max(1, Math.ceil(session.members.length / PAGE_SIZE));
      session.page = Math.min(totalPages - 1, session.page + 1);
      return interaction.update(buildMovePanel(session));
    }

    if (action === 'refresh') {
      session.members = await getDivisionMembers(interaction.guild);
      const activeIds = new Set(session.members.map((m) => m.id));
      for (const id of Array.from(session.selectedIds)) {
        if (!activeIds.has(id)) session.selectedIds.delete(id);
      }
      return interaction.update(buildMovePanel(session));
    }

    if (action === 'confirm') {
      return interaction.update(buildTargetRoomPanel(session));
    }

    if (action === 'target') {
      const targetChannelId = interaction.values[0];
      if (!targetChannelId || targetChannelId.startsWith('PUT_TIM_')) {
        return interaction.reply({
          content: 'لم يتم ضبط آيدي هذا الروم بعد في `TARGET_VOICE_ROOMS`.',
          flags: MessageFlags.Ephemeral
        });
      }

      await interaction.deferUpdate();

      const targetChannel = await interaction.guild.channels.fetch(targetChannelId).catch(() => null);
      if (!targetChannel || !targetChannel.isVoiceBased()) {
        return interaction.followUp({
          content: 'الروم الصوتي الهدف غير صالح.',
          flags: MessageFlags.Ephemeral
        });
      }

      const movedNames = [];
      let movedCount = 0;

      for (const userId of Array.from(session.selectedIds)) {
        const member = await interaction.guild.members.fetch(userId).catch(() => null);
        if (member && member.voice?.channelId) {
          try {
            await member.voice.setChannel(targetChannel);
            movedCount++;
            movedNames.push(`<@${member.id}>`);
            await sleep(250);
          } catch (err) {
            console.error(`[moveSystem] Failed moving ${userId}:`, err.message);
          }
        }
      }

      session.selectedIds.clear();
      session.members = await getDivisionMembers(interaction.guild);
      session.page = 0;

      await interaction.editReply(buildMovePanel(session));
      await interaction.followUp({
        content: `تم نقل **${movedCount}** عضو إلى **${targetChannel.name}**.`,
        flags: MessageFlags.Ephemeral
      });

      if (movedNames.length) {
        await sendMoveLog(client, {
          executorId: interaction.user.id,
          movedCount,
          targetName: targetChannel.name,
          movedMentions: movedNames
        });
      }
    }
  });
}

module.exports = { initMoveSystem };

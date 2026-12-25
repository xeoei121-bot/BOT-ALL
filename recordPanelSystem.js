const fs = require('fs-extra');
const path = require('path');
const { spawn } = require('child_process');
const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  PermissionsBitField
} = require('discord.js');
const {
  joinVoiceChannel,
  EndBehaviorType,
  entersState,
  VoiceConnectionStatus
} = require('@discordjs/voice');
const prism = require('prism-media');

// =========================
// ⚙️ إعدادات التسجيل (عدّلها)
// =========================
const CONFIG = {
  COMMAND_CHANNEL_ID: '1495466678136606942',               // آيدي الروم اللي تكتب فيه الأوامر (اتركه فاضي '' للسماح بأي روم)
  LOG_CHANNEL_ID: '1495466678136606942',  // آيدي روم اللوج
  STAFF_ROLE_ID: '1495462892026200104',   // آيدي رتبة الإدارة
  TEMP_DIR: path.join(__dirname, 'recordings_tmp')
};

const EPHEMERAL_FLAG = 64;

async function resolveGuildMember(interaction) {
  if (interaction.member?.roles?.cache) return interaction.member;
  if (!interaction.guild) return null;
  return interaction.guild.members.fetch(interaction.user.id).catch(() => null);
}

function hasStaffPermission(member) {
  if (!member) return false;
  if (member.permissions?.has?.(PermissionsBitField.Flags.Administrator)) return true;
  if (CONFIG.STAFF_ROLE_ID && member.roles?.cache?.has(CONFIG.STAFF_ROLE_ID)) return true;
  return false;
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    proc.stderr.on('data', (d) => { stderr += d.toString(); });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited ${code}: ${stderr.slice(-300)}`));
    });
  });
}

function buildPanelEmbed(state) {
  const speakersCount = state.currentSession ? state.currentSession.streams.size : 0;
  const voiceDisplay = state.targetVoiceChannelId
    ? `<#${state.targetVoiceChannelId}>`
    : 'ادخل روم صوتي ثم اكتب الأمر';

  return new EmbedBuilder()
    .setTitle('🎙️ لوحة تحكم التسجيل الصوتي')
    .setColor(state.isRecording ? 0xE74C3C : state.isConnected ? 0x2ECC71 : 0x5865F2)
    .addFields(
      { name: 'الروم الصوتي', value: voiceDisplay, inline: true },
      { name: 'روم اللوج', value: `<#${CONFIG.LOG_CHANNEL_ID}>`, inline: true },
      {
        name: 'الحالة',
        value: state.isRecording ? '🔴 جاري التسجيل' : state.isConnected ? '🟢 داخل الروم' : '⚪ خارج الروم',
        inline: true
      },
      {
        name: 'المتحدثون المسجّلون',
        value: state.currentSession ? `${speakersCount}` : '0',
        inline: true
      }
    )
    .setTimestamp();
}

function buildPanelRows(state) {
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('rec_join')
      .setLabel('دخول الروم')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(state.isConnected),
    new ButtonBuilder()
      .setCustomId('rec_start')
      .setLabel('بدء التسجيل')
      .setStyle(ButtonStyle.Success)
      .setDisabled(!state.isConnected || state.isRecording),
    new ButtonBuilder()
      .setCustomId('rec_stop')
      .setLabel('إيقاف التسجيل')
      .setStyle(ButtonStyle.Danger)
      .setDisabled(!state.isRecording)
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('rec_save')
      .setLabel('حفظ وإرسال للوق')
      .setStyle(ButtonStyle.Primary)
      .setDisabled(!state.currentSession || state.isRecording),
    new ButtonBuilder()
      .setCustomId('rec_delete')
      .setLabel('حذف التسجيل')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(!state.currentSession || state.isRecording)
  );

  return [row1, row2];
}

function closeSessionStreams(session) {
  if (!session?.streams) return;
  for (const [, entry] of session.streams) {
    try { entry.writeStream?.end?.(); } catch {}
  }
}

function initRecordPanelSystem(client) {
  if (client.__recPanelInitialized) return;
  client.__recPanelInitialized = true;

  fs.ensureDirSync(CONFIG.TEMP_DIR);

  const state = {
    isConnected: false,
    isRecording: false,
    connection: null,
    targetVoiceChannelId: null,
    currentSession: null
  };

  function attachReceiver() {
    if (!state.connection) return;
    const receiver = state.connection.receiver;
    receiver.speaking.removeAllListeners('start');

    receiver.speaking.on('start', (userId) => {
      if (!state.isRecording || !state.currentSession) return;
      const session = state.currentSession;

      let entry = session.streams.get(userId);
      if (!entry) {
        const pcmPath = path.join(session.dir, `${userId}.pcm`);
        const writeStream = fs.createWriteStream(pcmPath);
        entry = { pcmPath, writeStream };
        session.streams.set(userId, entry);
      }

      const opusStream = receiver.subscribe(userId, {
        end: { behavior: EndBehaviorType.AfterSilence, duration: 1000 }
      });

      const decoder = new prism.opus.Decoder({
        frameSize: 960,
        channels: 2,
        rate: 48000
      });

      opusStream.pipe(decoder).pipe(entry.writeStream, { end: false });
      opusStream.on('error', () => {});
      decoder.on('error', () => {});
    });
  }

  client.on('messageCreate', async (message) => {
    if (message.author.bot || !message.guild) return;
    const cmd = message.content.trim().toLowerCase();
    if (cmd !== '!recpanel' && cmd !== '!record') return;

    if (CONFIG.COMMAND_CHANNEL_ID && message.channel.id !== CONFIG.COMMAND_CHANNEL_ID) {
      return;
    }

    const member = message.member || (await message.guild.members.fetch(message.author.id).catch(() => null));
    if (!hasStaffPermission(member)) {
      return message.reply({ content: '❌ هذا الأمر للإدارة فقط.' }).catch(() => {});
    }

    const memberVoiceId = member?.voice?.channelId || null;
    if (!state.isConnected && memberVoiceId) {
      state.targetVoiceChannelId = memberVoiceId;
    }

    await message.channel.send({
      embeds: [buildPanelEmbed(state)],
      components: buildPanelRows(state)
    }).catch((err) => console.error('[recordPanelSystem] send error:', err));
  });

  client.on('interactionCreate', async (interaction) => {
    if (!interaction.isButton() || !interaction.customId.startsWith('rec_')) return;

    const member = await resolveGuildMember(interaction);
    if (!hasStaffPermission(member)) {
      return interaction.reply({ content: '❌ ليس لديك صلاحية.', flags: EPHEMERAL_FLAG });
    }

    const guild = interaction.guild;
    if (!guild) return;

    try {
      if (interaction.customId === 'rec_join') {
        const memberVoiceChannel = member?.voice?.channel;
        const voiceChannelId = memberVoiceChannel?.id || state.targetVoiceChannelId;

        if (!voiceChannelId) {
          return interaction.reply({
            content: '❌ لازم تكون داخل روم صوتي أولاً عشان أدخله معك.',
            flags: EPHEMERAL_FLAG
          });
        }

        const vc = await guild.channels.fetch(voiceChannelId).catch(() => null);
        if (!vc || !vc.isVoiceBased()) {
          return interaction.reply({ content: '❌ تعذر الوصول للروم الصوتي.', flags: EPHEMERAL_FLAG });
        }

        await interaction.deferUpdate();

        if (state.connection) {
          try { state.connection.destroy(); } catch {}
          state.connection = null;
        }

        const connection = joinVoiceChannel({
          channelId: vc.id,
          guildId: guild.id,
          adapterCreator: guild.voiceAdapterCreator,
          selfDeaf: false,
          selfMute: true
        });

        connection.on('stateChange', (oldState, newState) => {
          console.log(`[voice] ${oldState.status} -> ${newState.status}`);
        });

        try {
          await entersState(connection, VoiceConnectionStatus.Ready, 30_000);
        } catch {
          try { connection.destroy(); } catch {}
          state.isConnected = false;
          state.connection = null;
          await interaction.followUp({
            content: '❌ فشل إكمال الاتصال بالروم الصوتي (تأكد من GuildVoiceStates وصلاحيات Connect/View Channel).',
            flags: EPHEMERAL_FLAG
          }).catch(() => {});
          return;
        }

        state.connection = connection;
        state.targetVoiceChannelId = vc.id;
        attachReceiver();
        state.isConnected = true;

        await interaction.editReply({ embeds: [buildPanelEmbed(state)], components: buildPanelRows(state) });
        return;
      }

      if (interaction.customId === 'rec_start') {
        if (!state.isConnected) {
          return interaction.reply({ content: '❌ ادخل الروم أولاً.', flags: EPHEMERAL_FLAG });
        }
        const id = `rec_${Date.now()}`;
        const dir = path.join(CONFIG.TEMP_DIR, id);
        await fs.ensureDir(dir);
        state.currentSession = {
          id,
          dir,
          channelId: state.targetVoiceChannelId,
          startedAt: new Date().toISOString(),
          endedAt: null,
          streams: new Map()
        };
        state.isRecording = true;
        attachReceiver();
        await interaction.update({ embeds: [buildPanelEmbed(state)], components: buildPanelRows(state) });
        return;
      }

      if (interaction.customId === 'rec_stop') {
        state.isRecording = false;
        if (state.currentSession) {
          state.currentSession.endedAt = new Date().toISOString();
          closeSessionStreams(state.currentSession);
        }
        await interaction.update({ embeds: [buildPanelEmbed(state)], components: buildPanelRows(state) });
        return;
      }

      if (interaction.customId === 'rec_save') {
        if (!state.currentSession) {
          return interaction.reply({ content: '❌ لا يوجد تسجيل لحفظه.', flags: EPHEMERAL_FLAG });
        }
        await interaction.deferUpdate();

        const logChannel = await guild.channels.fetch(CONFIG.LOG_CHANNEL_ID).catch(() => null);
        if (!logChannel || !logChannel.isTextBased()) {
          return interaction.followUp({ content: '❌ LOG_CHANNEL_ID غير صحيح.', flags: EPHEMERAL_FLAG });
        }

        const session = state.currentSession;
        closeSessionStreams(session);

        const files = [];
        const oggPaths = [];

        for (const [userId, entry] of session.streams) {
          if (!(await fs.pathExists(entry.pcmPath))) continue;
          const stat = await fs.stat(entry.pcmPath);
          if (stat.size === 0) continue;

          const outOgg = path.join(session.dir, `${userId}.ogg`);
          await runFfmpeg([
            '-f', 's16le', '-ar', '48000', '-ac', '2',
            '-i', entry.pcmPath,
            '-c:a', 'libopus', '-b:a', '64k',
            outOgg
          ]);
          oggPaths.push(outOgg);
          files.push({ attachment: outOgg, name: `${userId}.ogg` });
        }

        if (oggPaths.length > 1) {
          const mixedOgg = path.join(session.dir, `${session.id}_combined.ogg`);
          const inputs = oggPaths.flatMap((p) => ['-i', p]);
          const filter = `${oggPaths.map((_, i) => `[${i}:a]`).join('')}amix=inputs=${oggPaths.length}:duration=longest[aout]`;
          await runFfmpeg([
            ...inputs,
            '-filter_complex', filter,
            '-map', '[aout]',
            '-c:a', 'libopus', '-b:a', '64k',
            mixedOgg
          ]);
          files.unshift({ attachment: mixedOgg, name: `${session.id}_combined.ogg` });
        }

        const recordedChannelMention = session.channelId ? `<#${session.channelId}>` : 'غير محدد';
        const embed = new EmbedBuilder()
          .setTitle('🎧 تسجيل صوتي محفوظ')
          .setColor(0x2ECC71)
          .addFields(
            { name: 'المعرّف', value: `\`${session.id}\``, inline: true },
            { name: 'الروم', value: recordedChannelMention, inline: true },
            { name: 'عدد الملفات', value: `${files.length}`, inline: true }
          )
          .setTimestamp();

        if (files.length === 0) {
          await logChannel.send({ content: '⚠️ لم يتم التقاط أي كلام مسموع في هذه الجلسة.', embeds: [embed] });
        } else {
          await logChannel.send({ embeds: [embed], files: files.slice(0, 10) });
        }

        await fs.remove(session.dir).catch(() => {});
        state.currentSession = null;
        if (state.connection) {
          try { state.connection.destroy(); } catch {}
          state.connection = null;
        }
        state.isConnected = false;
        state.isRecording = false;
        state.targetVoiceChannelId = null;

        await interaction.editReply({ embeds: [buildPanelEmbed(state)], components: buildPanelRows(state) });
        return;
      }

      if (interaction.customId === 'rec_delete') {
        if (state.currentSession) {
          closeSessionStreams(state.currentSession);
          await fs.remove(state.currentSession.dir).catch(() => {});
          state.currentSession = null;
        }
        state.isRecording = false;
        await interaction.update({ embeds: [buildPanelEmbed(state)], components: buildPanelRows(state) });
      }
    } catch (err) {
      console.error('[recordPanelSystem] error:', err);
      const msg = `⚠️ فشل التنفيذ: ${err.message}`;
      if (interaction.deferred || interaction.replied) {
        await interaction.followUp({ content: msg, flags: EPHEMERAL_FLAG }).catch(() => {});
      } else {
        await interaction.reply({ content: msg, flags: EPHEMERAL_FLAG }).catch(() => {});
      }
    }
  });
}

module.exports = { initRecordPanelSystem };

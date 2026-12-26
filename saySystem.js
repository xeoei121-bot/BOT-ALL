const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  ChannelType,
  EmbedBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle
} = require('discord.js');

// ====== إعدادات النظام ======
const SAY_CHANNEL_ID = '1495466678136606942'; // الروم المسموح فيه إرسال اللوحة الثابتة واستخدامها
const TITANIUM_LOGO_URL = 'https://www.image2url.com/r2/default/gifs/1798279297277-394515c9-a624-48ba-ba18-eeea9838b514.gif'; // رابط مباشر لشعار تيتانيوم
const TITANIUM_COLOR = 0x1b3b32;

// حط هنا آيديات الرتب المسموح لها فقط (بدون أي فحص صلاحيات)
const ALLOWED_ROLE_IDS = [
  'آيدي_الرتبة_المسموحة_1'
  // 'آيدي_الرتبة_المسموحة_2'
];

const PANEL_CUSTOM_IDS = {
  OPEN_MODAL: 'titanium_say_panel_open',
  CHANNEL_SELECT: 'titanium_say_channel_select',
  SEND_BTN: 'titanium_say_send_btn',
  CANCEL_BTN: 'titanium_say_cancel_btn'
};

const PENDING_DRAFTS = new Map();
const DRAFT_TTL_MS = 15 * 60 * 1000;

function hasAllowedRole(member) {
  if (!member?.roles?.cache || ALLOWED_ROLE_IDS.length === 0) return false;
  return member.roles.cache.some((role) => ALLOWED_ROLE_IDS.includes(role.id));
}

function cleanupExpiredDrafts() {
  const now = Date.now();
  for (const [key, draft] of PENDING_DRAFTS.entries()) {
    if (now > draft.expiresAt) {
      PENDING_DRAFTS.delete(key);
    }
  }
}

function buildPanelEmbed() {
  const embed = new EmbedBuilder()
    .setColor(TITANIUM_COLOR)
    .setTitle('لوحة إرسال الرسائل • Titanium')
    .setDescription(
      'لإرسال رسائل باسم البوت إلى أي روم:\n\n' +
        '1. اضغط **كتابة رسالة** لفتح نافذة النص.\n' +
        '2. ابحث عن الروم المطلوب واختره من القائمة.\n' +
        '3. اضغط **إرسال** للتأكيد.'
    )
    .setFooter({ text: 'Titanium' });

  if (TITANIUM_LOGO_URL && TITANIUM_LOGO_URL.startsWith('http')) {
    embed.setThumbnail(TITANIUM_LOGO_URL);
  }

  return embed;
}

function buildPanelComponents() {
  const openBtn = new ButtonBuilder()
    .setCustomId(PANEL_CUSTOM_IDS.OPEN_MODAL)
    .setLabel('كتابة رسالة')
    .setStyle(ButtonStyle.Primary);

  return [new ActionRowBuilder().addComponents(openBtn)];
}

function buildDraftComponents(draftKey, selectedChannelId = null, canSend = false) {
  const channelSelect = new ChannelSelectMenuBuilder()
    .setCustomId(`${PANEL_CUSTOM_IDS.CHANNEL_SELECT}:${draftKey}`)
    .setPlaceholder('ابحث واختر الروم...')
    .setChannelTypes([ChannelType.GuildText, ChannelType.GuildAnnouncement]);

  if (selectedChannelId) {
    channelSelect.setDefaultChannels([selectedChannelId]);
  }

  const sendBtn = new ButtonBuilder()
    .setCustomId(`${PANEL_CUSTOM_IDS.SEND_BTN}:${draftKey}`)
    .setLabel('إرسال')
    .setStyle(ButtonStyle.Success)
    .setDisabled(!canSend);

  const cancelBtn = new ButtonBuilder()
    .setCustomId(`${PANEL_CUSTOM_IDS.CANCEL_BTN}:${draftKey}`)
    .setLabel('إلغاء')
    .setStyle(ButtonStyle.Secondary);

  return [
    new ActionRowBuilder().addComponents(channelSelect),
    new ActionRowBuilder().addComponents(sendBtn, cancelBtn)
  ];
}

function initSaySystem(client) {
  if (client.__saySystemInitialized) return;
  client.__saySystemInitialized = true;

  // 1) أمر إرسال اللوحة الثابتة في الروم المحدد فقط
  client.on('messageCreate', async (message) => {
    if (message.author.bot || !message.guild) return;
    if (message.channel.id !== SAY_CHANNEL_ID) return;

    const cmd = message.content.trim().split(/\s+/)[0]?.toLowerCase();
    if (cmd !== '!saypanel' && cmd !== '!say') return;

    if (!hasAllowedRole(message.member)) return;

    await message.delete().catch(() => {});

    await message.channel.send({
      embeds: [buildPanelEmbed()],
      components: buildPanelComponents()
    });
  });

  // 2) التفاعلات الثابتة (لا تنهي اللوحة الأساسية)
  client.on('interactionCreate', async (interaction) => {
    if (!interaction.guild) return;

    cleanupExpiredDrafts();

    // فتح نافذة كتابة الرسالة من اللوحة الثابتة
    if (interaction.isButton() && interaction.customId === PANEL_CUSTOM_IDS.OPEN_MODAL) {
      if (interaction.channelId !== SAY_CHANNEL_ID) {
        return interaction.reply({ content: '❌ هذه اللوحة تعمل في الروم المحدد فقط.', ephemeral: true }).catch(() => {});
      }

      if (!hasAllowedRole(interaction.member)) {
        return interaction.reply({ content: '❌ هذا الزر للرتب المسموحة فقط.', ephemeral: true }).catch(() => {});
      }

      const draftKey = `${interaction.user.id}_${Date.now()}`;
      PENDING_DRAFTS.set(draftKey, {
        authorId: interaction.user.id,
        guildId: interaction.guild.id,
        content: null,
        channelId: null,
        expiresAt: Date.now() + DRAFT_TTL_MS
      });

      const modal = new ModalBuilder()
        .setCustomId(`titanium_say_modal:${draftKey}`)
        .setTitle('كتابة رسالة باسم البوت');

      const input = new TextInputBuilder()
        .setCustomId('titanium_say_text')
        .setLabel('الرسالة')
        .setStyle(TextInputStyle.Paragraph)
        .setPlaceholder('اكتب الرسالة هنا...')
        .setRequired(true)
        .setMaxLength(2000);

      modal.addComponents(new ActionRowBuilder().addComponents(input));
      await interaction.showModal(modal).catch(() => {});
      return;
    }

    // استلام النص وعرض قائمة البحث عن الروم
    if (interaction.isModalSubmit() && interaction.customId.startsWith('titanium_say_modal:')) {
      if (!hasAllowedRole(interaction.member)) {
        return interaction.reply({ content: '❌ هذا النظام للرتب المسموحة فقط.', ephemeral: true }).catch(() => {});
      }

      const draftKey = interaction.customId.split(':')[1];
      const draft = PENDING_DRAFTS.get(draftKey);

      if (!draft || draft.authorId !== interaction.user.id || Date.now() > draft.expiresAt) {
        return interaction.reply({ content: '❌ انتهت صلاحية المسودة، اضغط **كتابة رسالة** من اللوحة.', ephemeral: true }).catch(() => {});
      }

      const text = interaction.fields.getTextInputValue('titanium_say_text').trim();
      if (!text) {
        return interaction.reply({ content: '❌ لا يمكن إرسال رسالة فارغة.', ephemeral: true }).catch(() => {});
      }

      draft.content = text;
      draft.expiresAt = Date.now() + DRAFT_TTL_MS;

      const quoted = text.replace(/\n/g, '\n> ');
      await interaction.reply({
        content: `**الرسالة جاهزة:**\n> ${quoted}\n\nابحث واختر الروم ثم اضغط **إرسال**:`,
        components: buildDraftComponents(draftKey, draft.channelId, Boolean(draft.channelId)),
        ephemeral: true
      }).catch(() => {});
      return;
    }

    // اختيار الروم من قائمة البحث
    if (interaction.isChannelSelectMenu() && interaction.customId.startsWith(`${PANEL_CUSTOM_IDS.CHANNEL_SELECT}:`)) {
      if (!hasAllowedRole(interaction.member)) {
        return interaction.reply({ content: '❌ هذا النظام للرتب المسموحة فقط.', ephemeral: true }).catch(() => {});
      }

      const draftKey = interaction.customId.split(':')[1];
      const draft = PENDING_DRAFTS.get(draftKey);

      if (!draft || draft.authorId !== interaction.user.id || Date.now() > draft.expiresAt) {
        return interaction.reply({ content: '❌ انتهت صلاحية المسودة، أعد المحاولة من اللوحة.', ephemeral: true }).catch(() => {});
      }

      const selectedChannelId = interaction.values[0];
      draft.channelId = selectedChannelId;

      const quoted = (draft.content || '').replace(/\n/g, '\n> ');
      await interaction.update({
        content:
          `**الرسالة جاهزة:**\n> ${quoted}\n\n` +
          `الروم المحدد: <#${selectedChannelId}> — اضغط **إرسال** للتأكيد:`,
        components: buildDraftComponents(draftKey, selectedChannelId, true)
      }).catch(() => {});
      return;
    }

    // إرسال الرسالة للروم المختار
    if (interaction.isButton() && interaction.customId.startsWith(`${PANEL_CUSTOM_IDS.SEND_BTN}:`)) {
      if (!hasAllowedRole(interaction.member)) {
        return interaction.reply({ content: '❌ هذا النظام للرتب المسموحة فقط.', ephemeral: true }).catch(() => {});
      }

      const draftKey = interaction.customId.split(':')[1];
      const draft = PENDING_DRAFTS.get(draftKey);

      if (!draft || draft.authorId !== interaction.user.id || Date.now() > draft.expiresAt) {
        return interaction.reply({ content: '❌ انتهت صلاحية المسودة، أعد المحاولة من اللوحة.', ephemeral: true }).catch(() => {});
      }

      if (!draft.content || !draft.channelId) {
        return interaction.reply({ content: '❌ تأكد من كتابة الرسالة واختيار الروم أولاً.', ephemeral: true }).catch(() => {});
      }

      const targetChannel = await interaction.guild.channels.fetch(draft.channelId).catch(() => null);
      if (!targetChannel || !targetChannel.isTextBased()) {
        return interaction.reply({ content: '❌ تعذر الوصول للروم المختار.', ephemeral: true }).catch(() => {});
      }

      await targetChannel.send({ content: draft.content });
      PENDING_DRAFTS.delete(draftKey);

      await interaction.update({
        content: `✅ تم إرسال الرسالة إلى <#${targetChannel.id}>.`,
        components: []
      }).catch(() => {});
      return;
    }

    // إلغاء المسودة
    if (interaction.isButton() && interaction.customId.startsWith(`${PANEL_CUSTOM_IDS.CANCEL_BTN}:`)) {
      const draftKey = interaction.customId.split(':')[1];
      const draft = PENDING_DRAFTS.get(draftKey);

      if (draft && draft.authorId !== interaction.user.id) {
        return interaction.reply({ content: '❌ هذه المسودة ليست لك.', ephemeral: true }).catch(() => {});
      }

      PENDING_DRAFTS.delete(draftKey);
      await interaction.update({ content: '🗑️ تم إلغاء المسودة.', components: [] }).catch(() => {});
    }
  });
}

module.exports = { initSaySystem };

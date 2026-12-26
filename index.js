try {
  require('dotenv').config();
} catch (_) {
  // على Railway نعتمد على Variables مباشرة إذا dotenv غير مثبتة
}

const { Client, GatewayIntentBits, Partials, PermissionsBitField } = require('discord.js');
const fs = require('fs-extra');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.GuildMembers
  ],
  partials: [Partials.Channel, Partials.Message, Partials.Reaction]
});

// ====== القيم ======
const TOKEN = process.env.TOKEN;
const TARGET_CHANNEL_ID = "148316493543637496"; // روم الترشيحات
const LOG_CHANNEL_ID = "151446716322481280"; // روم اللوحة
const STARS_LOG_CHANNEL_ID = "156980615098409512"; // لوق نجوم التقسيمة

// الرتب (الكباتن)
const CAPTAIN_ROLE_ID = "1487063117375602819";
const BEST_CAPTAIN_ROLE_ID = "1487063698303352923";
const BELT_ROLE_ID = "1496134224795799592";
const GREATEST_CAPTAIN_ROLE_ID = "1498335510358266006";

// رتبة التحكم بالنجوم
const STAR_MANAGER_ROLE_ID = "1490133596709584976"; // نفس رتبة الإحصاء أيضًا

// لسهولة إدارة صلاحيات الإضافة والحذف
const STAR_MANAGERS = [
  STAR_MANAGER_ROLE_ID // رتبة الإحصاء
];

// ===========================

// تعيين الحد الأقصى لكل رتبة عند الترشيح
const ROLE_MAX = {
  [CAPTAIN_ROLE_ID]: 2,
  [BEST_CAPTAIN_ROLE_ID]: 2,
  [BELT_ROLE_ID]: 3,
  [GREATEST_CAPTAIN_ROLE_ID]: 4
};

const DATA_FILE = "./data.json";
const BOT_COMMANDS = new Set([
  "!start",
  "!end",
  "!addstar",
  "!removestar",
  "!done",
  "!wins",
  "!ترتيب",
  "!addwin",
  "!removewin",
  "!delwin",
  "!topwins",
  "!resetwins",
  "!board",
  "!top",
  "!all",
  "!total",
  "!res",
  "!move",
  "!clubs",
  "!setupclub",
  "!club",
  "!testboost",
  "!saypanel",
  "!say"
]);

function loadData() {
  fs.ensureFileSync(DATA_FILE);
  try {
    const raw = fs.readJsonSync(DATA_FILE);
    return {
      enabled: Boolean(raw.enabled),
      players: raw.players && typeof raw.players === "object" ? raw.players : {},
      leaderboardMessageId: raw.leaderboardMessageId || null
    };
  } catch {
    const fresh = { enabled: false, players: {}, leaderboardMessageId: null };
    fs.writeJsonSync(DATA_FILE, fresh, { spaces: 2 });
    return fresh;
  }
}

function saveData(data) {
  fs.writeJsonSync(DATA_FILE, data, { spaces: 2 });
}

async function sendStarsLog(title, color, fields) {
  try {
    const logChannel = await client.channels.fetch(STARS_LOG_CHANNEL_ID);
    if (!logChannel || !logChannel.isTextBased()) return;

    await logChannel.send({
      embeds: [
        {
          color,
          title,
          fields,
          footer: { text: "Division Stars • Stars Log" },
          timestamp: new Date().toISOString()
        }
      ]
    });
  } catch (err) {
    console.error("[index] Stars log error:", err.message);
  }
}

function getLeaderboard(data, guild) {
  const sorted = Object.entries(data.players)
    .sort((a, b) => b[1].stars - a[1].stars);

  let text = "🏆 **نجوم التقسيمات:**\n\n";

  if (sorted.length === 0) {
    text += "لا يوجد بيانات بعد.";
  } else {
    sorted.forEach(([id, info], i) => {
      const member = guild.members.cache.get(id);
      const name = member ? `<@${id}>` : `User(${id})`;
      text += `${i + 1}. ${name} — ${info.stars} ⭐\n`;
    });
  }

  return text;
}

async function updateLeaderboard() {
  const data = loadData();
  const channel = await client.channels.fetch(LOG_CHANNEL_ID).catch(() => null);
  if (!channel || !channel.isTextBased()) return;
  const guild = channel.guild;

  const content = getLeaderboard(data, guild);

  if (!data.leaderboardMessageId) {
    const msg = await channel.send(content);
    data.leaderboardMessageId = msg.id;
    saveData(data);
  } else {
    try {
      const msg = await channel.messages.fetch(data.leaderboardMessageId);
      await msg.edit(content);
    } catch {
      const msg = await channel.send(content);
      data.leaderboardMessageId = msg.id;
      saveData(data);
    }
  }
}

client.on("messageCreate", async (message) => {
  if (message.author.bot || !message.guild) return;

  try {
    const data = loadData();

    if (message.content.startsWith("!")) {
      const args = message.content.trim().split(/\s+/);
      const cmd = args[0].toLowerCase();

    // حذف الرسائل الإدارية غير التابعة لأوامر البوت داخل روم الترشيحات فقط
if (
  message.channel.id === TARGET_CHANNEL_ID &&
  !BOT_COMMANDS.has(cmd) &&
  message.member?.permissions?.has(PermissionsBitField.Flags.ManageMessages)
) {
  message.delete().catch(() => {});
}

      if (cmd === "!start") {
        if (!message.member?.roles?.cache?.some(r => STAR_MANAGERS.includes(r.id)) && !message.member?.permissions?.has(PermissionsBitField.Flags.Administrator)) {
          return message.reply("❌ هذا الأمر لرتبة التحكم بالنجوم فقط.");
        }
        data.enabled = true;
        saveData(data);
        await message.reply("✅ تم تفعيل ترشيحات نجوم التقسيمة.");
        await message.delete().catch(() => {});
        await sendStarsLog("▶️ تفعيل الترشيحات", 0x57f287, [
          { name: "المنفّذ", value: `<@${message.author.id}>`, inline: true }
        ]);
        return;
      }

      if (cmd === "!end") {
        if (!message.member?.roles?.cache?.some(r => STAR_MANAGERS.includes(r.id)) && !message.member?.permissions?.has(PermissionsBitField.Flags.Administrator)) {
          return message.reply("❌ هذا الأمر لرتبة التحكم بالنجوم فقط.");
        }
        data.enabled = false;

        const channel = await client.channels.fetch(LOG_CHANNEL_ID).catch(() => null);
        if (channel && channel.isTextBased()) {
          const finalBoard = getLeaderboard(data, channel.guild);
          await channel.send("🏆 **النتائج النهائية:**\n\n" + finalBoard);
        }

        data.players = {};
        data.leaderboardMessageId = null;
        saveData(data);

        await message.reply("⏹️ تم إنهاء وتصفير نجوم التقسيمة.");
        await message.delete().catch(() => {});
        await sendStarsLog("⏹️ إنهاء وتصفير النجوم", 0xed4245, [
          { name: "المنفّذ", value: `<@${message.author.id}>`, inline: true }
        ]);
        return;
      }

      // إضافة نقاط يدوي
      if (cmd === "!addstar") {
        if (!message.member?.roles?.cache?.some(r => STAR_MANAGERS.includes(r.id)) && !message.member?.permissions?.has(PermissionsBitField.Flags.Administrator)) return;

        const user = message.mentions.users.first();
        const amount = parseInt(args[2], 10) || 1;
        if (!user) return message.reply("❌ منشن العضو: `!addstar @عضو [العدد]`");

        if (!data.players[user.id]) data.players[user.id] = { stars: 0 };
        data.players[user.id].stars += amount;

        saveData(data);
        await updateLeaderboard();

        const logChannel = await client.channels.fetch(LOG_CHANNEL_ID).catch(() => null);
        if (logChannel && logChannel.isTextBased()) {
          await logChannel.send(`✅ ${message.author} أعطى ${user} ${amount} ⭐`);
        }

        await message.reply(`✅ تمت إضافة **${amount}** ⭐ لـ ${user}.`);
        await message.delete().catch(() => {});

        await sendStarsLog("⭐ إضافة نجوم يدوية", 0x57f287, [
          { name: "المنفّذ", value: `<@${message.author.id}>`, inline: true },
          { name: "العضو", value: `<@${user.id}>`, inline: true },
          { name: "العدد", value: `+${amount}`, inline: true },
          { name: "الإجمالي", value: `${data.players[user.id].stars} ⭐`, inline: true }
        ]);
        return;
      }

      // إزالة نقاط يدوي
      if (cmd === "!removestar") {
        if (!message.member?.roles?.cache?.some(r => STAR_MANAGERS.includes(r.id)) && !message.member?.permissions?.has(PermissionsBitField.Flags.Administrator)) return;

        const user = message.mentions.users.first();
        const amount = parseInt(args[2], 10) || 1;
        if (!user || !data.players[user.id]) return message.reply("❌ العضو غير موجود في القائمة.");

        data.players[user.id].stars -= amount;
        if (data.players[user.id].stars < 0) data.players[user.id].stars = 0;

        saveData(data);
        await updateLeaderboard();

        const logChannel = await client.channels.fetch(LOG_CHANNEL_ID).catch(() => null);
        if (logChannel && logChannel.isTextBased()) {
          await logChannel.send(`⚠️ ${message.author} أزال ${amount} ⭐ من ${user}`);
        }

        await message.reply(`⚠️ تمت إزالة **${amount}** ⭐ من ${user}.`);
        await message.delete().catch(() => {});

        await sendStarsLog("⚠️ إزالة نجوم يدوية", 0xfee75c, [
          { name: "المنفّذ", value: `<@${message.author.id}>`, inline: true },
          { name: "العضو", value: `<@${user.id}>`, inline: true },
          { name: "العدد", value: `-${amount}`, inline: true },
          { name: "المتبقي", value: `${data.players[user.id].stars} ⭐`, inline: true }
        ]);
        return;
      }
    }

    // ===== الترشيحات من الأعضاء =====
    if (!data.enabled) return;
    if (message.channel.id !== TARGET_CHANNEL_ID) return;

    const mentions = [...message.mentions.users.values()];
    if (mentions.length === 0) return;

    const memberRoles = message.member?.roles?.cache?.map(r => r.id) || [];
    let max = 2;
    for (const r of memberRoles) {
      if (ROLE_MAX[r]) {
        max = ROLE_MAX[r];
        break;
      }
    }

    if (mentions.length > max) {
      return message.reply(`ترشيحك لن يتم اعتماده بسبب ان ماعندك رتبة تسمح لك ترشح اكثر من ${max}`);
    }

    // إزالة التكرار
    const unique = [...new Set(mentions.map(u => u.id))];

    unique.forEach(id => {
      if (id === message.author.id) return; // منع الترشيح لنفسه

      if (!data.players[id]) {
        data.players[id] = { stars: 0 };
      }

      // ✅ الروم الثاني يسجل الترشيحات بدون حد
      data.players[id].stars += 1;
    });

    saveData(data);
    await updateLeaderboard();
  } catch (err) {
    console.error("[index] messageCreate error:", err.message);
  }
});

const { initWinsSystem } = require('./winsSystem');
const { initMoveSystem } = require('./moveSystem');
const { initClubsSystem } = require('./clubsSystem');
const { initWelcomeBoostSystem } = require('./welcomeBoostSystem');
const { initSaySystem } = require("./saySystem");
const { initClubSetupSystem } = require('./clubSetupSystem');
initClubSetupSystem(client);
initSaySystem(client);
initWelcomeBoostSystem(client);
initWinsSystem(client);
initMoveSystem(client);
initClubsSystem(client);

client.login(TOKEN);

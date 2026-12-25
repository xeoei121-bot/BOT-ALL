const { EmbedBuilder, PermissionsBitField } = require('discord.js');

// الربط (اسم الإيموجي = اسم الرتبة بالسيرفر)
const CLUBS = {
  // 🇸🇦 الدوري السعودي
  hilal: { name: 'هلالي', color: 0x0047AB },
  nassr: { name: 'نصراوي', color: 0xFCD116 },
  ahli: { name: 'أهلاوي', color: 0x006C35 },
  ittihad: { name: 'اتحادي', color: 0xFFC72C },
  taawoun: { name: 'تعاوني', color: 0xFFD700 },
  shabab: { name: 'شبابي', color: 0x000000 },
  Tottenham: { name: 'Tottenham', color: 0x0B8A42 },
  qadsiah: { name: 'قدساوي', color: 0xD4AF37 },

  // 🇪🇸 إسبانيا
  realmadrid: { name: 'Real Madrid', color: 0xFFFFFF },
  barcelona: { name: 'Barcelona', color: 0x004D98 },
  atletico: { name: 'Atletico Madrid', color: 0xCB3524 },

  // 🏴 إنجلترا
  mancity: { name: 'Manchester City', color: 0x6CABDD },
  manutd: { name: 'Manchester United', color: 0xDA291C },
  liverpool: { name: 'Liverpool', color: 0xC8102E },
  chelsea: { name: 'Chelsea', color: 0x034694 },
  arsenal: { name: 'Arsenal', color: 0xEF0107 },

  // 🇩🇪 ألمانيا
  bayern: { name: 'Bayern Munich', color: 0xDC052D },
  dortmund: { name: 'Borussia Dortmund', color: 0xFDE100 },

  // 🇮🇹 إيطاليا
  juventus: { name: 'Juventus', color: 0x000000 },
  inter: { name: 'Inter Milan', color: 0x0068A8 },
  milan: { name: 'AC Milan', color: 0x9B1B30 },

  // 🇫🇷 فرنسا
  psg: { name: 'Paris Saint-Germain', color: 0x004170 }
};

async function getOrCreateRole(guild, club) {
  let role = guild.roles.cache.find((r) => r.name === club.name);
  if (!role) {
    role = await guild.roles.create({
      name: club.name,
      color: club.color
    });
  }
  return role;
}

function initClubsSystem(client) {
  // 📩 إرسال الإيمبد
  client.on('messageCreate', async (message) => {
    if (message.author.bot || !message.guild) return;

    if (message.content.trim() === '!clubs') {
      if (!message.member?.permissions?.has(PermissionsBitField.Flags.Administrator)) return;

      const embed = new EmbedBuilder()
        .setTitle('🏆 اختر ناديك المفضل')
        .setThumbnail('https://www.image2url.com/r2/default/gifs/1798207614269-fee56dd7-7632-4c48-9755-2aec94fc7add.gif');

      const msg = await message.channel.send({ embeds: [embed] });

      for (const emoji of Object.keys(CLUBS)) {
        try {
          await msg.react(emoji);
        } catch (err) {
          console.log('[clubsSystem] Emoji error:', emoji, err.message);
        }
      }

      message.delete().catch(() => {});
    }
  });

  // إضافة رياكشن
  client.on('messageReactionAdd', async (reaction, user) => {
    if (user.bot) return;
    try {
      if (reaction.partial) await reaction.fetch();
      if (reaction.message.partial) await reaction.message.fetch();
      if (!reaction.message.guild) return;

      const club = CLUBS[reaction.emoji.name];
      if (!club) return;

      const member = await reaction.message.guild.members.fetch(user.id).catch(() => null);
      if (!member) return;

      const role = await getOrCreateRole(reaction.message.guild, club);
      await member.roles.add(role);
    } catch (err) {
      console.error('[clubsSystem] ReactionAdd error:', err.message);
    }
  });

  // إزالة رياكشن
  client.on('messageReactionRemove', async (reaction, user) => {
    if (user.bot) return;
    try {
      if (reaction.partial) await reaction.fetch();
      if (reaction.message.partial) await reaction.message.fetch();
      if (!reaction.message.guild) return;

      const club = CLUBS[reaction.emoji.name];
      if (!club) return;

      const member = await reaction.message.guild.members.fetch(user.id).catch(() => null);
      if (!member) return;

      const role = reaction.message.guild.roles.cache.find((r) => r.name === club.name);
      if (!role) return;

      await member.roles.remove(role);
    } catch (err) {
      console.error('[clubsSystem] ReactionRemove error:', err.message);
    }
  });
}

module.exports = { initClubsSystem };

/** Аватарка всех ботов: src/client/bot.png. Её же получает игрок, чьей картинки нет в папке pfp. */
export const BOT_CHARACTER = 'bot';

export const DEALER_NAME = 'Поли-тян';

/** Своя картинка игрока: own:<отпечаток содержимого>. Сами байты лежат в памяти сервера, адрес /avatar/<отпечаток> */
export const OWN_AVATAR = /^own:([0-9a-f]{32})$/;
export const AVATAR_MAX_MB = 8;

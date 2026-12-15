// Troque o PIN antes de publicar. Ele fica visível no código do site:
// serve para evitar mexidas acidentais, não é segurança de verdade.
window.CONFIG = {
  ADMIN_PIN: "1234",
  STATE_URL: "data/estado-campeonato.json",
  // 12 times de elite da Europa (FIFA 26). Edite nomes à vontade; "short" é o texto da roleta.
  TEAMS: [
    { name: "Real Madrid", short: "Real Madrid" },
    { name: "Manchester City", short: "Man. City" },
    { name: "Bayern de Munique", short: "Bayern" },
    { name: "Paris Saint-Germain", short: "PSG" },
    { name: "FC Barcelona", short: "Barcelona" },
    { name: "Liverpool", short: "Liverpool" },
    { name: "Arsenal", short: "Arsenal" },
    { name: "Inter de Milão", short: "Inter" },
    { name: "Bayer Leverkusen", short: "Leverkusen" },
    { name: "Atlético de Madrid", short: "Atlético" },
    { name: "Chelsea", short: "Chelsea" },
    { name: "Manchester United", short: "Man. United" }
  ]
};

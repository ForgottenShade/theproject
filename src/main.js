// Entry point: set up the display and windows, then show the main menu.
// Global keys: H = your homes and businesses, I = bag, + / - = zoom, B = borders, N = place names, P = people panel (in a town), J = quest journal, Esc = close the open window (or open the pause menu).
window.addEventListener("load", function () {
  Game.init();
  InventoryUI.init();
  Menu.init();
  Dialogue.init();
  FleetUI.init();
  EstateUI.init();
  MapUI.init();

  window.addEventListener("keydown", function (e) {
    if (Menu.isOpen()) {
      if (e.key === "Escape" && Game.running) { Menu.close(); }
      return;
    }
    if ((e.key === "+" || e.key === "=" || e.key === "-" || e.key === "_") && Game.running) {
      e.preventDefault();
      Game.zoomBy(e.key === "-" || e.key === "_" ? -1 : 1);
      return;
    }
    if ((e.key === "b" || e.key === "B") && Game.running) {
      e.preventDefault();
      Game.toggleBorders();
      return;
    }
    if ((e.key === "n" || e.key === "N") && Game.running) {
      e.preventDefault();
      MapUI.toggleNames(); // names of the places you know, on the world map
      return;
    }
    if ((e.key === "p" || e.key === "P") && Game.running) {
      e.preventDefault();
      Game.showPeople = !Game.showPeople;
      UI.hud();
      return;
    }
    if (Dialogue.isOpen()) { return; } // its own keys (1-9, Esc)
    if ((e.key === "v" || e.key === "V") && Game.running) {
      e.preventDefault();
      FleetUI.toggle(); // your caravans and ships (src/ui/FleetUI.js)
      return;
    }
    if ((e.key === "h" || e.key === "H") && Game.running) {
      e.preventDefault();
      EstateUI.toggle(); // your homes and businesses (src/ui/EstateUI.js)
      return;
    }
    if (EstateUI.isOpen()) {
      if (e.key === "Escape") { e.preventDefault(); EstateUI.close(); }
      return;
    }
    if (FleetUI.isOpen()) {
      if (e.key === "Escape") { e.preventDefault(); FleetUI.close(); }
      return;
    }
    if ((e.key === "j" || e.key === "J") && Game.running) {
      e.preventDefault();
      Dialogue.journal(); // your quests (src/systems/Quests.js)
      return;
    }
    if (e.key === "Escape" && MapUI.isInfoOpen()) { MapUI.closeInfo(); return; }
    if (e.key === "Escape") {
      if (InventoryUI.companion) { InventoryUI.closeCompanion(); }
      else if (InventoryUI.shop) { InventoryUI.closeShop(); }
      else if (InventoryUI.chest) { InventoryUI.closeChest(); }
      else if (InventoryUI.open) { InventoryUI.toggle(false); }
      else { Menu.open(); }
    } else if ((e.key === "i" || e.key === "I" || e.key === "Tab") && Game.player) {
      e.preventDefault();
      InventoryUI.toggle();
    }
  });
});

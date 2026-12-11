// Entry point: set up the display and windows, then show the main menu.
// Global keys: H = your homes and businesses, I = bag, + / - = zoom, B = borders, N = place names, P = people panel (in a town), J = quest journal, Esc = close the open window (or open the pause menu).
window.addEventListener("load", function () {
  Keys.load(); // key bindings (src/ui/Keys.js)
  Game.init();
  InventoryUI.init();
  Menu.init();
  WorldSetup.init(); // the new game setup screen
  Dialogue.init();
  FleetUI.init();
  EstateUI.init();
  MapUI.init();
  Save.init(); // Continue, Save game and Load game in the menu, and the autosave (src/systems/Save.js)

  window.addEventListener("keydown", function (e) {
    if (Keys.capturing()) { return; }
    if (Menu.isOpen()) {
      if (e.key === "Escape" && WorldSetup.isOpen()) { WorldSetup.close(); return; } // back from the new game setup
      if (e.key === "Escape" && Game.running) { Menu.close(); }
      return;
    }
    if ((Keys.is("zoomin", e.key) || Keys.is("zoomout", e.key)) && Game.running) {
      e.preventDefault();
      Game.zoomBy(Keys.is("zoomout", e.key) ? -1 : 1);
      return;
    }
    if (Keys.is("borders", e.key) && Game.running) {
      e.preventDefault();
      Game.toggleBorders();
      return;
    }
    if (Keys.is("names", e.key) && Game.running) {
      e.preventDefault();
      MapUI.toggleNames(); // names of the places you know, on the world map
      return;
    }
    if (Keys.is("people", e.key) && Game.running) {
      e.preventDefault();
      Game.showPeople = !Game.showPeople;
      UI.hud();
      return;
    }
    if (Dialogue.isOpen()) { return; } // its own keys (1-9, Esc)
    if (Keys.is("fleet", e.key) && Game.running) {
      e.preventDefault();
      FleetUI.toggle(); // your caravans and ships (src/ui/FleetUI.js)
      return;
    }
    if (Keys.is("estate", e.key) && Game.running) {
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
    if (Keys.is("journal", e.key) && Game.running) {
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
    } else if (Keys.is("bag", e.key) && Game.player) {
      e.preventDefault();
      InventoryUI.toggle();
    }
  });
});

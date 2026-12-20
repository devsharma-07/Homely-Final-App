import { cleanup, render, screen, waitFor, waitForElementToBeRemoved, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { addDays } from "./expiry";
import { DEFAULT_SETTINGS } from "./homelyStore";

/** Answers the online recipe library (TheMealDB) from these meals, so tests never reach the real site. */
function mealDbFetch(named: Record<string, unknown>[] = [], byIngredient: Record<string, unknown>[] = []) {
  const reply = (meals: unknown) => new Response(JSON.stringify({ meals }), { status: 200 });
  return async (input: RequestInfo | URL) => {
    const url = String(input);
    // Name searches only; the weekly library download (search.php?f=) finds nothing, so it doesn't change the counts.
    if (url.includes("search.php?s=")) return reply(named);
    if (url.includes("search.php?f=")) return reply(null);
    if (url.includes("filter.php")) return reply(byIngredient.map(({ idMeal, strMeal }) => ({ idMeal, strMeal })));
    if (url.includes("lookup.php")) return reply(byIngredient.filter((meal) => url.endsWith(`i=${meal.idMeal}`)));
    return new Response(JSON.stringify({}), { status: 200 });
  };
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(mealDbFetch()));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function saveFridge(items: { name: string; category: string; quantity: number; unit: string; days: number }[]) {
  const now = new Date();
  localStorage.setItem(
    "larder.v1",
    JSON.stringify({
      items: items.map(({ days, ...rest }, index) => ({ id: `id${index}`, ...rest, expiry: addDays(now, days), addedAt: now.toISOString() })),
      settings: DEFAULT_SETTINGS,
      onboarded: true,
    }),
  );
}

describe("App", () => {
  it("welcomes a first-time user and can load the sample fridge", async () => {
    render(<App />);
    const welcome = screen.getByRole("dialog", { name: "Welcome to Homely" });
    await userEvent.click(within(welcome).getByRole("button", { name: "Start tracking" }));
    await waitForElementToBeRemoved(welcome);
    const fridgeSummary = screen.getByRole("heading", { name: "My Fridge" }).closest(".summary-column") as HTMLElement;
    expect(within(fridgeSummary).getByText("27")).toBeTruthy();
  });

  it("starts empty with a prompt to scan when the sample fridge is unchecked", async () => {
    render(<App />);
    await userEvent.click(screen.getByRole("checkbox", { name: /Load a sample fridge/ }));
    await userEvent.click(screen.getByRole("button", { name: "Start tracking" }));
    expect(screen.getByRole("heading", { name: "Start by scanning your groceries" })).toBeTruthy();
  });

  it("offers a fridge scan above the receipt scan, each with camera and photo-library options", async () => {
    saveFridge([]);
    render(<App />);
    await userEvent.click(screen.getAllByRole("button", { name: "Scan groceries" })[0]);
    const dialog = screen.getByRole("dialog", { name: "Scan groceries" });
    const fridge = within(dialog).getByRole("button", { name: /Scan your fridge or pantry/ });
    const receipt = within(dialog).getByRole("button", { name: /Scan a receipt/ });
    expect(fridge.compareDocumentPosition(receipt) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await userEvent.click(receipt);
    const receiptDialog = screen.getByRole("dialog", { name: "Scan a receipt" });
    expect(within(receiptDialog).getByText("Take a photo")).toBeTruthy();
    expect(within(receiptDialog).getByText("Choose a photo")).toBeTruthy();
  });

  it("scans several fridge photos, lets one be removed, and updates food already in the fridge instead of adding it twice", async () => {
    saveFridge([{ name: "Eggs", category: "Protein", quantity: 12, unit: "count", days: 20 }]);
    // jsdom can't decode or draw images, so stand in for the browser's photo tools.
    vi.stubGlobal("createImageBitmap", async () => ({ width: 2000, height: 1500, close: () => undefined }));
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage: () => undefined } as unknown as CanvasRenderingContext2D);
    const toDataURL = vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/jpeg;base64,AAAA");
    URL.createObjectURL = () => "blob:photo";
    URL.revokeObjectURL = () => undefined;
    let sent: { mode?: string; images?: unknown[]; known?: string[] } = {};
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input) !== "/api/scan") return mealDbFetch()(input);
        sent = JSON.parse(String(init?.body));
        return new Response(
          JSON.stringify({
            photoKind: "fridge",
            items: [
              { name: "Eggs", category: "Protein", quantity: 6, unit: "count", shelfLifeDays: 10, shelfLifeNote: "", level: "full" },
              { name: "Milk", category: "Dairy", quantity: 1, unit: "carton", shelfLifeDays: 4, shelfLifeNote: "Opened milk: use within about 4 days", level: "half" },
            ],
          }),
          { status: 200 },
        );
      }),
    );
    render(<App />);
    await userEvent.click(screen.getAllByRole("button", { name: "Scan groceries" })[0]);
    await userEvent.click(screen.getByRole("button", { name: /Scan your fridge or pantry/ }));
    const dialog = screen.getByRole("dialog", { name: "Scan your fridge or pantry" });
    const photo = (name: string) => new File(["x"], name, { type: "image/jpeg" });

    await userEvent.upload(within(dialog).getByLabelText(/Choose photos/), [photo("shelf.jpg"), photo("door.jpg"), photo("pantry.jpg")]);
    expect(within(dialog).getAllByRole("img", { name: /^Photo \d/ })).toHaveLength(3);
    await userEvent.click(within(dialog).getByRole("button", { name: "Remove photo 3" }));
    expect(within(dialog).getAllByRole("img", { name: /^Photo \d/ })).toHaveLength(2);
    await userEvent.click(within(dialog).getByRole("button", { name: "Scan 2 photos" }));

    const review = await screen.findByRole("dialog", { name: "Found 2 items" });
    expect(sent).toMatchObject({ mode: "fridge", known: ["Eggs"] });
    expect(sent.images).toHaveLength(2);
    expect(within(review).getAllByText(/Already in your fridge/)).toHaveLength(1);
    expect((within(review).getByRole("combobox", { name: "How full" }) as HTMLSelectElement).value).toBe("half");
    await userEvent.click(within(review).getByRole("button", { name: "Add 1 new, update 1" }));

    expect(await screen.findByText("Added 1 item and updated 1 item in your fridge")).toBeTruthy();
    const saved = JSON.parse(localStorage.getItem("larder.v1")!).items as { name: string; quantity: number; level?: string }[];
    expect(saved).toHaveLength(2);
    expect(saved.find((item) => item.name === "Eggs")?.quantity).toBe(6);
    expect(saved.find((item) => item.name === "Milk")?.level).toBe("half");
    getContext.mockRestore();
    toDataURL.mockRestore();
    vi.unstubAllGlobals();
  });

  it("lists saved fridge items soonest-expiring first, and quantity buttons work", async () => {
    saveFridge([
      { name: "Rice", category: "Grains", quantity: 1, unit: "bag", days: 200 },
      { name: "Spinach", category: "Produce", quantity: 2, unit: "bag", days: 2 },
    ]);
    render(<App />);
    await userEvent.click(screen.getAllByRole("button", { name: /My Fridge|Fridge/ })[0]);
    const list = await screen.findByRole("list", { name: "Items in your fridge" });
    const names = within(list)
      .getAllByRole("listitem")
      .map((row) => row.querySelector(".item-name")?.textContent);
    expect(names).toEqual(["Spinach", "Rice"]);
    await userEvent.click(screen.getByRole("button", { name: "One less Spinach" }));
    const spinachRow = screen.getByRole("button", { name: "One less Spinach" }).closest("li")!;
    expect(within(spinachRow).getByText("1 bag")).toBeTruthy();
  });

  it("fills in the category, unit, and an estimated use-by date as you type a food, and still lets you change the date", async () => {
    saveFridge([{ name: "Rice", category: "Grains", quantity: 1, unit: "bag", days: 200 }]);
    render(<App />);
    await userEvent.click(screen.getAllByRole("button", { name: /My Fridge|Fridge/ })[0]);
    const form = await screen.findByRole("form", { name: "Add an item by hand" });
    const field = (label: string) => within(form).getByLabelText(label) as HTMLInputElement;

    await userEvent.type(field("Ingredient"), "Flour");
    expect(field("Category").value).toBe("Grains");
    expect(field("Unit").value).toBe("bag");
    expect(field("Use-by date").value).toBe(addDays(new Date(), 180));
    expect(within(form).getByText(/Flour: about 6 months in the pantry/)).toBeTruthy();

    // Your own date wins, even if you keep typing the name.
    await userEvent.clear(field("Use-by date"));
    await userEvent.type(field("Use-by date"), "2027-01-15");
    await userEvent.type(field("Ingredient"), " (bread)");
    expect(field("Use-by date").value).toBe("2027-01-15");
    expect(within(form).getByText(/Using your date/)).toBeTruthy();
    await userEvent.click(within(form).getByRole("button", { name: "Use Homely's estimate" }));
    expect(field("Use-by date").value).toBe(addDays(new Date(), 180));

    await userEvent.click(within(form).getByRole("button", { name: /Add/ }));
    const saved = JSON.parse(localStorage.getItem("larder.v1")!).items.find((item: { name: string }) => item.name === "Flour (bread)");
    expect(saved).toMatchObject({ category: "Grains", unit: "bag", expirySource: "typed" });
  });

  it("shows how much of a package is left, says when a recipe needs more, and puts a Low package on the grocery list", async () => {
    saveFridge([
      { name: "Eggs", category: "Protein", quantity: 2, unit: "count", days: 10 },
      { name: "Spinach", category: "Produce", quantity: 1, unit: "bag", days: 4 },
      { name: "Black pepper", category: "Condiments", quantity: 1, unit: "jar", days: 400 },
    ]);
    render(<App />);
    // Two eggs aren't enough for an omelette that needs three.
    await userEvent.type(screen.getByRole("searchbox", { name: "Search recipes" }), "omelette");
    await userEvent.click(await screen.findByRole("button", { name: /^Veggie Omelette/ }));
    const dialog = await screen.findByRole("dialog", { name: /Veggie Omelette/ });
    expect(within(dialog).getByText("Only 2 left · needs 3")).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitForElementToBeRemoved(() => screen.queryByRole("dialog", { name: /Veggie Omelette/ }));

    // Flour with its bag size shows the amount left.
    await userEvent.click(screen.getAllByRole("button", { name: /My Fridge|Fridge/ })[0]);
    const form = await screen.findByRole("form", { name: "Add an item by hand" });
    await userEvent.type(within(form).getByLabelText("Ingredient"), "Flour");
    await userEvent.type(within(form).getByLabelText(/Size of each bag/), "2");
    await userEvent.selectOptions(within(form).getByLabelText("Size unit"), "kg");
    await userEvent.click(within(form).getByRole("button", { name: /Add/ }));
    const list = screen.getByRole("list", { name: "Items in your fridge" });
    const flourRow = within(list).getByText("Flour").closest("li")!;
    expect(flourRow.textContent).toContain("About 2 kg left · Full");

    // Pepper has no size: set it to Low by hand, and it goes on the grocery list.
    const pepperRow = within(list).getByText("Black pepper").closest("li")!;
    expect(pepperRow.textContent).toContain("Full · tap to update");
    await userEvent.click(within(pepperRow).getByRole("button", { name: /Black pepper: details/ }));
    const details = await screen.findByRole("dialog", { name: "Black pepper" });
    await userEvent.click(within(details).getByRole("button", { name: "Low" }));
    await userEvent.click(within(details).getByRole("button", { name: /Save changes/ }));
    await waitForElementToBeRemoved(() => screen.queryByRole("dialog", { name: "Black pepper" }));
    expect(within(list).getByText("Black pepper").closest("li")!.textContent).toContain("Low");
    await userEvent.click(screen.getAllByRole("button", { name: /Grocery list/ })[0]);
    const pepperEntries = await screen.findAllByText("Black pepper");
    expect(pepperEntries.some((entry) => entry.closest("li")?.textContent?.includes("Running low"))).toBe(true);
  }, 15_000);

  it("keeps Restock soon, the dashboard alert, and the grocery list on the same count as the fridge changes", async () => {
    saveFridge([
      { name: "Milk", category: "Dairy", quantity: 0, unit: "carton", days: 5 },
      { name: "Yogurt", category: "Dairy", quantity: 2, unit: "cup", days: -1 },
      { name: "Avocado", category: "Produce", quantity: 2, unit: "count", days: 4 },
    ]);
    render(<App />);
    const restockPanel = () => screen.getByRole("heading", { name: "Restock soon" }).closest("section")!;
    expect(within(restockPanel()).getByText("2 to buy")).toBeTruthy();
    expect(within(restockPanel()).getByText("Milk")).toBeTruthy();
    expect(within(restockPanel()).getByText("Expired")).toBeTruthy();

    // Using the second-to-last avocado puts it on every list at once.
    await userEvent.click(screen.getAllByRole("button", { name: /My Fridge|Fridge/ })[0]);
    await userEvent.click(await screen.findByRole("button", { name: "One less Avocado" }));
    expect(within(restockPanel()).getByText("3 to buy")).toBeTruthy();
    expect(within(restockPanel()).getByText("Last one left")).toBeTruthy();

    await userEvent.click(within(restockPanel()).getByRole("button", { name: "Open grocery list" }));
    await screen.findByText("Grocery list", { selector: "h2" });
    // The same count on the grocery list's header and in Restock soon beside it.
    expect(screen.getAllByText("3 to buy")).toHaveLength(2);
    expect(within(restockPanel()).queryByRole("button", { name: "Open grocery list" })).toBeNull();
  });

  it("shows the fridge and grocery list at the top, and Use it up finds recipes for an item", async () => {
    saveFridge([
      { name: "Spinach", category: "Produce", quantity: 1, unit: "bag", days: 1 },
      { name: "Eggs", category: "Protein", quantity: 6, unit: "count", days: 3 },
      { name: "Milk", category: "Dairy", quantity: 0, unit: "carton", days: 4 },
      { name: "Yogurt", category: "Dairy", quantity: 1, unit: "cup", days: -2 },
    ]);
    render(<App />);
    const summary = screen.getByRole("region", { name: "Your kitchen today" });
    expect(within(summary).getByRole("list", { name: "Items by category" }).textContent).toContain("Produce 1");
    expect(within(summary).getByText("Running low or expired").nextElementSibling?.textContent).toBe("2");
    expect(within(summary).queryByRole("button", { name: /^Today: / })).toBeNull();

    // Soonest first, food past its date in its own group, and an empty carton isn't something to use up.
    const useItUp = screen.getByRole("region", { name: "Use it up" });
    const chipsIn = (list: string) => within(within(useItUp).getByRole("list", { name: list })).getAllByRole("button").map((chip) => chip.textContent);
    expect(chipsIn("Expiring in the next 3 days")).toEqual(["SpinachTomorrow", "Eggs3 days"]);
    expect(chipsIn("Expired")).toEqual(["YogurtExpired 2 days ago"]);
    expect(within(useItUp).queryByRole("button", { name: /^View all/ })).toBeNull();
    await userEvent.click(within(useItUp).getByRole("button", { name: "Find recipes that use Spinach (tomorrow)" }));
    expect((screen.getByRole("searchbox", { name: "Search recipes" }) as HTMLInputElement).value).toBe("Spinach");
    expect(await screen.findByRole("region", { name: 'Results for "Spinach"' })).toBeTruthy();
  });

  it("counts expired eggs as available for a recipe, but flags them on the card and in the ingredient list", async () => {
    saveFridge([
      { name: "Eggs", category: "Protein", quantity: 6, unit: "count", days: -5 },
      { name: "Spinach", category: "Produce", quantity: 1, unit: "bag", days: 4 },
      { name: "Bell Pepper", category: "Produce", quantity: 1, unit: "count", days: 6 },
      { name: "Cheddar Cheese", category: "Dairy", quantity: 1, unit: "block", days: 10 },
      { name: "Butter", category: "Dairy", quantity: 1, unit: "stick", days: 20 },
    ]);
    render(<App />);
    const recommended = screen.getByRole("region", { name: "Recommended for you" });
    const card = within(recommended).getByRole("button", { name: /Veggie Omelette/ });
    expect(card.textContent).toContain("You have everything");
    expect(within(card).getByText("Uses expired food")).toBeTruthy();
    await userEvent.click(card);
    const dialog = await screen.findByRole("dialog", { name: /Veggie Omelette/ });
    const eggsRow = within(dialog).getByText("Expired 5 days ago · check before use").closest("li")!;
    expect(eggsRow.textContent).toContain("✓");
    expect(eggsRow.textContent).not.toContain("need to buy");
  });

  it("shows 3 items per Use it up group, with View all for the rest", async () => {
    saveFridge(
      ["Apple", "Basil", "Carrot", "Dill", "Endive"].map((name, index) => ({ name, category: "Produce", quantity: 1, unit: "count", days: index % 3 })),
    );
    render(<App />);
    const soonList = screen.getByRole("list", { name: "Expiring in the next 3 days" });
    expect(within(soonList).getAllByRole("button", { name: /^Find recipes/ })).toHaveLength(3);
    await userEvent.click(within(soonList).getByRole("button", { name: "View all 5" }));
    expect(within(soonList).getAllByRole("button", { name: /^Find recipes/ })).toHaveLength(5);
    await userEvent.click(within(soonList).getByRole("button", { name: "Show less" }));
    expect(within(soonList).getAllByRole("button", { name: /^Find recipes/ })).toHaveLength(3);
  });

  it("keeps the recipe filters behind one Filters button that shows how many are on", async () => {
    saveFridge([]);
    render(<App />);
    expect(screen.queryByRole("combobox", { name: "Cuisine" })).toBeNull();
    const filtersButton = screen.getByRole("button", { name: /^Filters/ });
    await userEvent.click(filtersButton);
    expect(filtersButton.getAttribute("aria-expanded")).toBe("true");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Cuisine" }), "Italian");
    expect(filtersButton.textContent).toContain("1");
    expect(await screen.findByRole("region", { name: "Filtered recipes" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(filtersButton.textContent).not.toContain("1");
  });

  it("explains where a date came from, and marks it 'Set by you' after you change it", async () => {
    saveFridge([{ name: "Spinach", category: "Produce", quantity: 1, unit: "bag", days: 2 }]);
    const saved = JSON.parse(localStorage.getItem("larder.v1")!);
    saved.items[0] = { ...saved.items[0], expirySource: "scan", expiryNote: "Leafy greens: about 4 days refrigerated" };
    localStorage.setItem("larder.v1", JSON.stringify(saved));
    render(<App />);
    await userEvent.click(screen.getAllByRole("button", { name: /My Fridge|Fridge/ })[0]);
    const row = (await screen.findByRole("button", { name: "Spinach: details and expiry date" })).closest("li")!;
    expect(within(row).getByText("Estimated")).toBeTruthy();

    await userEvent.click(within(row).getByRole("button", { name: "Spinach: details and expiry date" }));
    const details = screen.getByRole("dialog", { name: "Spinach" });
    expect(within(details).getByText(/Estimated by Homely from your scan/)).toBeTruthy();
    expect(within(details).getByText(/Leafy greens: about 4 days refrigerated/)).toBeTruthy();

    const dateInput = within(details).getByLabelText("Use-by date");
    await userEvent.clear(dateInput);
    await userEvent.type(dateInput, addDays(new Date(), 6));
    await userEvent.click(within(details).getByRole("button", { name: "Save changes" }));
    await waitForElementToBeRemoved(details);
    const updatedRow = screen.getByRole("button", { name: "Spinach: details and expiry date" }).closest("li")!;
    expect(within(updatedRow).getByText("Set by you")).toBeTruthy();
  });

  it("opens My Fridge with the matching filter when a dashboard number is clicked", async () => {
    saveFridge([
      { name: "Rice", category: "Grains", quantity: 1, unit: "bag", days: 200 },
      { name: "Spinach", category: "Produce", quantity: 1, unit: "bag", days: 2 },
      { name: "Milk", category: "Dairy", quantity: 1, unit: "carton", days: -1 },
    ]);
    render(<App />);
    const shownItems = async () => {
      const list = await screen.findByRole("list", { name: "Items in your fridge" });
      return within(list)
        .getAllByRole("listitem")
        .map((row) => row.querySelector(".item-name")?.textContent);
    };
    const activeFilter = () => screen.getByRole("button", { pressed: true }).textContent;
    const backToDashboard = async () => {
      await userEvent.click(screen.getAllByRole("button", { name: /^(Dashboard|Home)$/ })[0]);
      await screen.findByRole("heading", { name: "Recommended for you" });
    };

    await userEvent.click(screen.getByRole("button", { name: "1 expiring soon" }));
    expect(await shownItems()).toEqual(["Spinach"]);
    expect(activeFilter()).toBe("Expiring soon");

    await backToDashboard();
    await userEvent.click(screen.getByRole("button", { name: "1 expired" }));
    expect(await shownItems()).toEqual(["Milk"]);
    expect(activeFilter()).toBe("Expired");

    await backToDashboard();
    await userEvent.click(screen.getByRole("button", { name: /Open My Fridge/ }));
    expect(await shownItems()).toEqual(["Milk", "Spinach", "Rice"]);
    expect(activeFilter()).toBe("All");
  });

  it("opens My Fridge on 'All' from the normal Fridge tab, even after a filtered visit", async () => {
    saveFridge([
      { name: "Rice", category: "Grains", quantity: 1, unit: "bag", days: 200 },
      { name: "Milk", category: "Dairy", quantity: 1, unit: "carton", days: -1 },
    ]);
    render(<App />);
    await userEvent.click(screen.getByRole("button", { name: "1 expired" }));
    await screen.findByRole("list", { name: "Items in your fridge" });
    await userEvent.click(screen.getAllByRole("button", { name: /^(Dashboard|Home)$/ })[0]);
    await screen.findByRole("heading", { name: "Recommended for you" });
    await userEvent.click(screen.getAllByRole("button", { name: /^(My Fridge|Fridge)/ })[0]);
    await screen.findByRole("list", { name: "Items in your fridge" });
    expect(screen.getByRole("button", { pressed: true }).textContent).toBe("All");
  });

  it("buys the amount set on the grocery list: add 3 bananas, Check all, change to 4, and the fridge gets 4", async () => {
    saveFridge([]);
    render(<App />);
    await userEvent.click(screen.getAllByRole("button", { name: /Grocery list/ })[0]);
    await userEvent.type(await screen.findByRole("textbox", { name: "Add an item to the grocery list" }), "Bananas");
    const howMany = screen.getByRole("spinbutton", { name: "How many to buy" });
    await userEvent.clear(howMany);
    await userEvent.type(howMany, "3");
    await userEvent.click(screen.getByRole("button", { name: /^Add$/ }));
    expect((screen.getByRole("spinbutton", { name: "How many Bananas to buy" }) as HTMLInputElement).value).toBe("3");

    await userEvent.click(screen.getByRole("button", { name: /Check all/ }));
    expect((screen.getByRole("checkbox", { name: /Bananas/ }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByRole("button", { name: /Uncheck all/ })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "One more Bananas" }));
    await userEvent.click(screen.getByRole("button", { name: /Done shopping: add 1 to fridge/ }));

    await userEvent.click(screen.getAllByRole("button", { name: /My Fridge/ })[0]);
    const bananas = (await screen.findAllByText("Bananas"))[0].closest("li") as HTMLElement;
    expect(within(bananas).getByText(/^4/)).toBeTruthy();
  });

  it("adds a recipe's missing ingredients to the grocery list from its details, and Undo takes them off", async () => {
    saveFridge([
      { name: "Eggs", category: "Protein", quantity: 6, unit: "count", days: 5 },
      { name: "Spinach", category: "Produce", quantity: 1, unit: "bag", days: 4 },
      { name: "Bell Pepper", category: "Produce", quantity: 1, unit: "count", days: 6 },
    ]);
    render(<App />);
    const recommended = screen.getByRole("region", { name: "Recommended for you" });
    await userEvent.click(within(recommended).getByRole("button", { name: /Veggie Omelette/ }));
    const dialog = await screen.findByRole("dialog", { name: /Veggie Omelette/ });
    const addedNames = () => JSON.parse(localStorage.getItem("larder.v1")!).grocery.added.map((entry: { name: string }) => entry.name);

    await userEvent.click(within(dialog).getByRole("button", { name: "Add 2 missing ingredients to grocery list" }));
    expect(addedNames()).toEqual(["Cheddar cheese", "Butter"]);
    expect(screen.getByText(/Added 2 ingredients for Veggie Omelette to your grocery list/)).toBeTruthy();
    expect(within(dialog).getByText(/All missing ingredients are on your grocery list/)).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(addedNames()).toEqual([]);
    expect(within(dialog).getByRole("button", { name: "Add 2 missing ingredients to grocery list" })).toBeTruthy();
  });

  it("clears only the items the current filter shows, and Undo brings them back", async () => {
    saveFridge([
      { name: "Rice", category: "Grains", quantity: 1, unit: "bag", days: 200 },
      { name: "Milk", category: "Dairy", quantity: 1, unit: "carton", days: -1 },
      { name: "Yogurt", category: "Dairy", quantity: 1, unit: "cup", days: -3 },
    ]);
    render(<App />);
    await userEvent.click(screen.getByRole("button", { name: /^2 expired/ }));
    await screen.findByRole("list", { name: "Items in your fridge" });
    await userEvent.click(screen.getByRole("button", { name: /Clear 2 expired items/ }));

    const saved = () => JSON.parse(localStorage.getItem("larder.v1")!).items.map((item: { name: string }) => item.name);
    const confirm = screen.getByRole("dialog", { name: "Clear 2 expired items?" });
    expect(within(confirm).getByText("Milk")).toBeTruthy();
    expect(within(confirm).getByText("Yogurt")).toBeTruthy();
    expect(saved()).toEqual(["Rice", "Milk", "Yogurt"]);
    await userEvent.click(within(confirm).getByRole("button", { name: "Clear 2 items" }));
    expect(saved()).toEqual(["Rice"]);
    expect(screen.getByRole("status").textContent).toMatch(/Cleared 2 items from your fridge/);

    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(saved()).toEqual(["Rice", "Milk", "Yogurt"]);
  });

  it("removes nothing if you cancel the confirmation", async () => {
    saveFridge([
      { name: "Rice", category: "Grains", quantity: 1, unit: "bag", days: 200 },
      { name: "Milk", category: "Dairy", quantity: 1, unit: "carton", days: -1 },
    ]);
    render(<App />);
    await userEvent.click(screen.getAllByRole("button", { name: /^(My Fridge|Fridge)/ })[0]);
    await userEvent.click(await screen.findByRole("button", { name: /Clear all 2 items/ }));
    const confirm = screen.getByRole("dialog", { name: "Clear all 2 items?" });
    await userEvent.click(within(confirm).getByRole("button", { name: "Cancel" }));
    await waitForElementToBeRemoved(confirm);
    expect(JSON.parse(localStorage.getItem("larder.v1")!).items).toHaveLength(2);
  });

  it("cooks a recipe one step at a time, with a timer, and logs it when done", async () => {
    saveFridge([{ name: "Eggs", category: "Protein", quantity: 6, unit: "count", days: 20 }]);
    render(<App />);
    await userEvent.click(screen.getAllByRole("button", { name: /^Shakshuka/ })[0]);
    const preview = screen.getByRole("dialog", { name: /Shakshuka/ });
    expect(within(preview).getByText("For 2 servings")).toBeTruthy();
    expect(within(preview).getByText(/^Garlic/).closest("li")!.textContent).toContain("2 cloves");
    await userEvent.click(within(preview).getByRole("button", { name: "Cook this recipe" }));

    const cooking = await screen.findByRole("dialog", { name: "Cooking Shakshuka" });
    expect(within(cooking).getByText("Step 1 of 4")).toBeTruthy();
    // Each step lists the ingredients it uses, with amounts.
    const stepIngredients = within(cooking).getByRole("list", { name: "Ingredients for this step" });
    expect(stepIngredients.textContent).toBe("Onion1Bell pepper1Garlic2 cloves");
    expect(within(cooking).getByRole("button", { name: "Previous step" }).hasAttribute("disabled")).toBe(true);

    await userEvent.click(within(cooking).getByRole("button", { name: "Next step" }));
    expect(await within(cooking).findByText("Step 2 of 4")).toBeTruthy();
    await userEvent.click(await within(cooking).findByRole("button", { name: "Start timer" }));
    expect(await within(cooking).findByText("10:00")).toBeTruthy();

    await userEvent.keyboard("{ArrowRight}{ArrowRight}");
    expect(await within(cooking).findByText("Step 4 of 4")).toBeTruthy();
    expect(within(cooking).getByRole("button", { name: /Step 2 ·/ })).toBeTruthy();

    await userEvent.click(within(cooking).getByRole("button", { name: /Done cooking/ }));
    const servings = await screen.findByRole("dialog", { name: "How much Shakshuka did you eat?" });
    await userEvent.click(within(servings).getByRole("button", { name: /Log meal/ }));
    await waitForElementToBeRemoved(cooking);
    const saved = JSON.parse(localStorage.getItem("larder.v1")!);
    expect(saved.cooking).toBeNull();
    expect(saved.cookLog).toEqual([expect.objectContaining({ recipeId: "r15", servingsEaten: 1, cooked: true })]);
    // Shakshuka uses 4 of the 6 eggs.
    expect(saved.items[0].quantity).toBe(2);
  });

  it("minimizes cooking to keep browsing, then reopens on the same step", async () => {
    saveFridge([]);
    const saved = JSON.parse(localStorage.getItem("larder.v1")!);
    localStorage.setItem("larder.v1", JSON.stringify({ ...saved, cooking: { recipeId: "r15", stepIndex: 2, timers: [] } }));
    render(<App />);
    const cooking = await screen.findByRole("dialog", { name: "Cooking Shakshuka" });
    await userEvent.click(within(cooking).getByRole("button", { name: "Minimize and keep browsing" }));
    await waitForElementToBeRemoved(cooking);

    // Browsing works while cooking: switch tabs, and the session is still there.
    await userEvent.click(screen.getAllByRole("button", { name: /^(My Fridge|Fridge)/ })[0]);
    const bar = await screen.findByRole("button", { name: /Now cooking Shakshuka, step 3 of 4/ });
    await userEvent.click(bar);
    const reopened = await screen.findByRole("dialog", { name: "Cooking Shakshuka" });
    expect(within(reopened).getByText("Step 3 of 4")).toBeTruthy();
  });

  // Regression: the page stayed unscrollable after minimizing or stopping cooking, because the
  // cooking screen opened while the recipe popup was closing and later restored its "locked" state.
  it("lets the page scroll again after minimizing or stopping cooking", async () => {
    saveFridge([]);
    render(<App />);
    const scrollLocked = () => document.body.style.overflow === "hidden";

    await userEvent.click(screen.getAllByRole("button", { name: /^Shakshuka/ })[0]);
    await userEvent.click(within(screen.getByRole("dialog", { name: /Shakshuka/ })).getByRole("button", { name: "Cook this recipe" }));
    const cooking = await screen.findByRole("dialog", { name: "Cooking Shakshuka" });
    await waitForElementToBeRemoved(() => screen.queryByRole("dialog", { name: /^Shakshuka/ }));
    expect(scrollLocked()).toBe(true);

    await userEvent.click(within(cooking).getByRole("button", { name: "Minimize and keep browsing" }));
    await waitForElementToBeRemoved(cooking);
    // The unlock happens as the closing animation finishes, which can lag a moment under load.
    await waitFor(() => expect(scrollLocked()).toBe(false));

    await userEvent.click(screen.getAllByRole("button", { name: /Now cooking Shakshuka/ })[0]);
    const reopened = await screen.findByRole("dialog", { name: "Cooking Shakshuka" });
    await userEvent.click(within(reopened).getByRole("button", { name: "Stop cooking" }));
    const confirmStop = await within(reopened).findByRole("alertdialog", { name: "Stop cooking?" });
    await userEvent.click(within(confirmStop).getByRole("button", { name: "Stop cooking" }));
    await waitForElementToBeRemoved(reopened);
    await waitFor(() => expect(scrollLocked()).toBe(false));
  });

  it("offers 'Resume cooking' for the current recipe and asks before switching to another", async () => {
    saveFridge([]);
    const saved = JSON.parse(localStorage.getItem("larder.v1")!);
    localStorage.setItem("larder.v1", JSON.stringify({ ...saved, cooking: { recipeId: "r15", stepIndex: 1, timers: [] } }));
    render(<App />);
    const cooking = await screen.findByRole("dialog", { name: "Cooking Shakshuka" });
    await userEvent.click(within(cooking).getByRole("button", { name: "Minimize and keep browsing" }));
    await waitForElementToBeRemoved(cooking);

    await userEvent.click(screen.getAllByRole("button", { name: /^Shakshuka/ })[0]);
    expect(within(screen.getByRole("dialog", { name: /Shakshuka/ })).getByRole("button", { name: "Resume cooking" })).toBeTruthy();
    await userEvent.keyboard("{Escape}");

    await userEvent.click(screen.getAllByRole("button", { name: /^Greek Yogurt Parfait/ })[0]);
    await userEvent.click(within(screen.getByRole("dialog", { name: /Greek Yogurt Parfait/ })).getByRole("button", { name: "Cook this recipe" }));
    const confirm = await screen.findByRole("dialog", { name: "Stop cooking Shakshuka?" });
    await userEvent.click(within(confirm).getByRole("button", { name: "Switch to Greek Yogurt Parfait" }));
    expect(JSON.parse(localStorage.getItem("larder.v1")!).cooking).toMatchObject({ recipeId: "r1", stepIndex: 0 });
  });

  it("logs a typed-in serving amount, and rejects one that isn't a number", async () => {
    saveFridge([]);
    render(<App />);
    await userEvent.click(screen.getAllByRole("button", { name: /^Shakshuka/ })[0]);
    await userEvent.click(within(screen.getByRole("dialog", { name: /Shakshuka/ })).getByRole("button", { name: /Log it without cooking mode/ }));
    const question = await screen.findByRole("dialog", { name: "How much Shakshuka did you eat?" });
    const other = within(question).getByLabelText("Other amount");

    await userEvent.type(other, "lots");
    await userEvent.click(within(question).getByRole("button", { name: /Log meal/ }));
    expect(within(question).getByRole("alert").textContent).toMatch(/Enter a number/);

    await userEvent.clear(other);
    await userEvent.type(other, "0.75");
    expect(within(question).getByRole("radio", { name: "1" }).getAttribute("aria-checked")).toBe("false");
    expect(within(question).getByText("255 kcal")).toBeTruthy();
    await userEvent.click(within(question).getByRole("button", { name: /Log meal/ }));
    await waitForElementToBeRemoved(question);
    expect(JSON.parse(localStorage.getItem("larder.v1")!).cookLog[0]).toMatchObject({ recipeId: "r15", servingsEaten: 0.75 });
  });

  it("asks how much you ate, and shows it in My Nutrition, with 'cooked for others' adding nothing", async () => {
    saveFridge([]);
    render(<App />);
    const logRecipe = async (name: string, servingsLabel: string) => {
      await userEvent.click(screen.getAllByRole("button", { name: new RegExp(`^${name}`) })[0]);
      await userEvent.click(within(screen.getByRole("dialog", { name: new RegExp(name) })).getByRole("button", { name: /Log it without cooking mode/ }));
      const question = await screen.findByRole("dialog", { name: `How much ${name} did you eat?` });
      await userEvent.click(within(question).getByRole("radio", { name: servingsLabel }));
      await userEvent.click(within(question).getByRole("button", { name: /Log meal/ }));
      await waitForElementToBeRemoved(question);
    };
    await logRecipe("Shakshuka", "1");
    await logRecipe("Veggie Omelette", "None, cooked for others");

    // Today's progress shows in the side panel (and near the top on phones), and opens My Nutrition.
    const todayCards = screen.getAllByRole("button", { name: /^Today: 340 of \d+ calories. Open My Nutrition/ });
    expect(todayCards.map((card) => card.closest(".phone-today, .side-column")!.className)).toEqual(["phone-today", "side-column"]);
    await userEvent.click(todayCards[0]);
    const today = await screen.findByRole("region", { name: "Today's nutrition" });
    expect(within(today).getByText("340")).toBeTruthy();
    const meals = screen.getByRole("region", { name: "Meals today" });
    expect(within(meals).getByRole("button", { name: /Shakshuka, Cooked · ate 1 serving/ })).toBeTruthy();
    expect(within(meals).getByRole("button", { name: /Veggie Omelette, Cooked for others/ })).toBeTruthy();

    // On My Nutrition, meals that fit what's left replace the goal card, and open a recipe when tapped.
    expect(screen.queryByRole("button", { name: /^Today: / })).toBeNull();
    const suggestions = screen.getByRole("region", { name: "Meals to reach your goal" });
    expect(within(suggestions).getByText(/1,860 kcal left today/)).toBeTruthy();
    expect(within(suggestions).queryByRole("button", { name: /Shakshuka/ })).toBeNull();
    const [firstMeal] = within(suggestions).getAllByRole("button");
    const firstName = within(firstMeal).getByText((_, element) => element?.className === "recipe-name").textContent!;
    await userEvent.click(firstMeal);
    expect(await screen.findByRole("dialog", { name: new RegExp(firstName) })).toBeTruthy();
    // A long flow (two meals logged, then My Nutrition and a suggestion), so it gets more than the default 5 seconds.
  }, 15_000);

  it("plans the week from My Nutrition: generates every meal, places a recommendation by tapping, and shows the plan on the dashboard", async () => {
    saveFridge([
      { name: "Eggs", category: "Protein", quantity: 12, unit: "count", days: 20 },
      { name: "Spinach", category: "Produce", quantity: 1, unit: "bag", days: 2 },
      { name: "Bell Pepper", category: "Produce", quantity: 3, unit: "count", days: 8 },
    ]);
    // Google's AI is busy, so Homely plans the week on its own.
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "busy" }), { status: 503 })));
    // jsdom has no scrolling; "Plan my week" scrolls My Nutrition to the plan.
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    render(<App />);

    // The dashboard's short version starts empty and leads to My Nutrition.
    const dashboardPlan = screen.getByRole("region", { name: "This week's meals" });
    await userEvent.click(within(dashboardPlan).getByRole("button", { name: /Plan my week/ }));
    const overview = await screen.findByRole("region", { name: "Meal plan" });
    expect(scrollIntoView).toHaveBeenCalled();
    await userEvent.click(within(overview).getByRole("button", { name: /Edit plan/ }));

    const planner = await screen.findByRole("dialog", { name: "Meal plan" });
    await userEvent.click(within(planner).getByRole("button", { name: /Generate the week/ }));
    expect(await within(planner).findByText(/AI is busy right now, so Homely planned this/)).toBeTruthy();
    expect(within(planner).getAllByRole("button", { name: /^Remove / })).toHaveLength(28);

    // Tap a recommendation, then a slot, to add it there; Undo takes it back off.
    const [suggestion] = within(planner).getAllByRole("button", { name: /Tap, then tap a slot to add it/ });
    await userEvent.click(suggestion);
    expect(within(planner).getByText(/tap a meal slot to put it there/)).toBeTruthy();
    await userEvent.click(within(planner).getAllByRole("gridcell")[0]);
    expect(within(planner).getAllByRole("button", { name: /^Remove / })).toHaveLength(29);
    await userEvent.click(within(planner).getByRole("button", { name: "Undo" }));
    expect(within(planner).getAllByRole("button", { name: /^Remove / })).toHaveLength(28);

    await userEvent.click(within(planner).getByRole("button", { name: "Close" }));
    await waitForElementToBeRemoved(planner);
    expect(within(overview).getByText(/meals planned on/).textContent).toMatch(/28 meals planned on 7 of 7 days/);

    // The dashboard now lists today's meals.
    await userEvent.click(screen.getAllByRole("button", { name: /Dashboard|Home/ })[0]);
    const filled = await screen.findByRole("region", { name: "This week's meals" });
    expect(within(filled).getByRole("heading", { name: "Today" })).toBeTruthy();
    expect(within(filled).getAllByRole("button", { name: /Breakfast|Lunch|Dinner|Snacks/ })).toHaveLength(4);
  }, 30_000);

  it("shows a calendar of days, and a day's breakdown and goal status when one is tapped", async () => {
    saveFridge([]);
    const saved = JSON.parse(localStorage.getItem("larder.v1")!);
    const noon = new Date();
    noon.setHours(12, 0, 0, 0);
    // 3½ servings of Chicken Burrito Bowl = 2,135 kcal: within 10% of the 2,200 goal.
    saved.cookLog = [{ id: "m1", recipeId: "r17", cookedAt: noon.toISOString(), servingsEaten: 3.5, cooked: true }];
    localStorage.setItem("larder.v1", JSON.stringify(saved));
    render(<App />);
    await userEvent.click(screen.getAllByRole("button", { name: /^(My Nutrition|Nutrition)/ })[0]);

    const calendar = await screen.findByRole("region", { name: "Calendar" });
    const todayButton = within(calendar).getByRole("button", { name: /2,135 kcal, goal met/ });
    expect(todayButton.getAttribute("aria-current")).toBe("date");

    await userEvent.click(within(calendar).getByRole("button", { name: "Week" }));
    await waitFor(() => expect(within(calendar).getAllByRole("button", { name: /day,/ })).toHaveLength(7));

    await userEvent.click(within(calendar).getByRole("button", { name: /2,135 kcal, goal met/ }));
    const panel = await screen.findByRole("dialog", { name: /^Today,/ });
    expect(within(panel).getByRole("status").textContent).toMatch(/Calorie goal met/);
    expect(within(panel).getByRole("button", { name: /Chicken Burrito Bowl, Cooked · ate 3½ servings/ })).toBeTruthy();
  });

  it("doesn't let you open days that haven't happened yet", async () => {
    saveFridge([]);
    render(<App />);
    await userEvent.click(screen.getAllByRole("button", { name: /^(My Nutrition|Nutrition)/ })[0]);
    const calendar = await screen.findByRole("region", { name: "Calendar" });
    await userEvent.click(within(calendar).getByRole("button", { name: "Next month" }));
    // Wait for this month's days to slide out, so only next month's are left.
    await waitFor(() => expect(within(calendar).queryByRole("button", { current: "date" })).toBeNull());
    const nextMonthDays = within(calendar).getAllByRole("button", { name: /nothing logged/ });
    expect(nextMonthDays.length).toBeGreaterThanOrEqual(28);
    expect(nextMonthDays.every((day) => day.hasAttribute("disabled"))).toBe(true);
    expect(within(calendar).getByRole("button", { name: "Back to today" })).toBeTruthy();
  });

  it("searches recipes, then creates new ones with AI that can be cooked", async () => {
    saveFridge([{ name: "Spinach", category: "Produce", quantity: 1, unit: "bag", days: 4 }]);
    const aiRecipe = {
      name: "Spinach Lemon Linguine",
      emoji: "🍋",
      cuisine: "Italian",
      ingredients: ["pasta", "spinach", "lemon"],
      tags: ["vegetarian"],
      goalTags: [],
      allergens: ["gluten"],
      calories: 460,
      time: 20,
      servings: 2,
      steps: ["Boil the pasta, about 10 minutes.", "Wilt the spinach with lemon, about 2 minutes.", "Toss together and serve."],
      nutrition: { protein: 18, carbs: 70, fat: 12, fiber: 6, sugar: 4 },
    };
    const linguinePhoto = { url: "https://images.unsplash.com/photo-linguine?ixid=abc", credit: "Ana Cook", creditUrl: "https://unsplash.com/@anacook" };
    const libraryFetch = mealDbFetch();
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      if (String(input) === "/api/recipes") return new Response(JSON.stringify({ recipes: [aiRecipe] }), { status: 200 });
      if (String(input) === "/api/photos") return new Response(JSON.stringify({ photos: [linguinePhoto] }), { status: 200 });
      return libraryFetch(input);
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<App />);

    await userEvent.type(screen.getByRole("searchbox", { name: "Search recipes" }), "pasta");
    const results = await screen.findByRole("region", { name: 'Results for "pasta"' });
    expect(within(results).getByRole("button", { name: /Pesto Pasta/ })).toBeTruthy();

    const ai = screen.getByRole("region", { name: 'Create tailored "pasta" recipes' });
    await userEvent.click(within(ai).getByRole("button", { name: /Create recipes/ }));
    const newRecipe = await within(ai).findByRole("button", { name: /Spinach Lemon Linguine/ });
    expect(within(newRecipe).getByText("Made for you")).toBeTruthy();
    // A real photo of the dish is looked up for the new recipe and shown on its card.
    await waitFor(() => expect(newRecipe.querySelector("img")?.getAttribute("src")).toContain("https://images.unsplash.com/photo-linguine"));
    // It matches "pasta" too, but shows only in the AI section, not again in the search results.
    expect(within(results).queryByRole("button", { name: /Spinach Lemon Linguine/ })).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith("/api/recipes", expect.objectContaining({ method: "POST" }));
    const aiCall = fetchMock.mock.calls.find(([url]) => url === "/api/recipes")!;
    const sent = JSON.parse(aiCall[1]!.body as string);
    expect(sent).toMatchObject({ query: "pasta", fridge: ["spinach"], diet: "Omnivore" });
    expect(within(ai).getByText("9/10 today")).toBeTruthy();

    await userEvent.click(newRecipe);
    await userEvent.click(within(screen.getByRole("dialog", { name: /Spinach Lemon Linguine/ })).getByRole("button", { name: "Cook this recipe" }));
    expect(await screen.findByRole("dialog", { name: "Cooking Spinach Lemon Linguine" })).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("larder.v1")!).generatedRecipes[0]).toMatchObject({ name: "Spinach Lemon Linguine", photo: linguinePhoto });
    vi.unstubAllGlobals();
  });

  it("adds real recipes from the web to search results, 10 at a time, with a button to load more", async () => {
    saveFridge([]);
    const meal = (id: number, name: string, ingredients: string[]) => ({
      idMeal: String(id),
      strMeal: name,
      strCategory: "Vegetarian",
      strArea: "Tunisian",
      strInstructions: "Whisk the eggs.\nCook gently.",
      strMealThumb: `https://www.themealdb.com/images/${id}.jpg`,
      strYoutube: "https://www.youtube.com/watch?v=abc",
      ...Object.fromEntries(ingredients.flatMap((ingredient, index) => [[`strIngredient${index + 1}`, ingredient], [`strMeasure${index + 1}`, "2"]])),
    });
    const named = [meal(1, "Egg Drop Soup", ["Eggs", "Vegetable Stock"])];
    const byIngredient = Array.from({ length: 14 }, (_, index) => meal(100 + index, `Web Bake ${index + 1}`, ["Flour", "Sugar", "Egg"]));
    vi.stubGlobal("fetch", vi.fn(mealDbFetch(named, byIngredient)));
    render(<App />);

    await userEvent.type(screen.getByRole("searchbox", { name: "Search recipes" }), "egg");
    const results = await screen.findByRole("region", { name: 'Results for "egg"' });
    const soup = await within(results).findByRole("button", { name: /Egg Drop Soup/ });
    expect(within(soup).getByText("From the web")).toBeTruthy();
    // Homely's 3 egg dishes and 2 that use eggs, plus 1 + 10 from the web (4 more not looked up yet).
    expect(within(results).getByText("16+ recipes")).toBeTruthy();
    expect(within(results).getAllByRole("button", { name: /kcal|ingredients/ })).toHaveLength(10);

    await userEvent.click(within(results).getByRole("button", { name: "Load more recipes" }));
    await waitFor(() => expect(within(results).getAllByRole("button", { name: /kcal|ingredients/ })).toHaveLength(20));
    expect(within(results).getByText("20 recipes")).toBeTruthy();
    expect(within(results).queryByRole("button", { name: "Load more recipes" })).toBeNull();
    expect(within(results).getByText(/That's every egg recipe/)).toBeTruthy();

    await userEvent.click(soup);
    const dialog = screen.getByRole("dialog", { name: /Egg Drop Soup/ });
    expect(within(dialog).getByRole("link", { name: /Watch on YouTube/ }).getAttribute("href")).toBe("https://www.youtube.com/watch?v=abc");
    expect(within(dialog).getByText("Cook gently.")).toBeTruthy();
  });

  it("cooks and logs an online recipe with Homely's AI estimate, or a rough one when the AI isn't available", async () => {
    saveFridge([]);
    const soup = {
      idMeal: "7",
      strMeal: "Leek Broth",
      strArea: "British",
      strInstructions: "Slice the leeks.\nSimmer for 20 minutes.",
      strIngredient1: "Leeks",
      strMeasure1: "2",
      strIngredient2: "Butter",
      strMeasure2: "2 tbsp",
    };
    const library = mealDbFetch([soup]);
    let aiAvailable = true;
    const estimate = { servings: 2, minutes: 30, calories: 250, nutrition: { protein: 4, carbs: 20, fat: 17, fiber: 3, sugar: 5 } };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input) !== "/api/nutrition") return library(input);
        return aiAvailable ? new Response(JSON.stringify(estimate), { status: 200 }) : new Response(JSON.stringify({ error: "busy" }), { status: 503 });
      }),
    );
    render(<App />);
    const openSoup = async () => {
      const results = await screen.findByRole("region", { name: 'Results for "leek"' });
      await userEvent.click(await within(results).findByRole("button", { name: /Leek Broth/ }));
      return screen.getByRole("dialog", { name: /Leek Broth/ });
    };

    // Without the AI, a rough estimate from the ingredients: 2 leeks (88 kcal) + 2 tbsp butter (215 kcal), for 4 servings.
    aiAvailable = false;
    await userEvent.type(screen.getByRole("searchbox", { name: "Search recipes" }), "leek");
    let dialog = await openSoup();
    expect(await within(dialog).findByText(/roughly 76 kcal · serves 4/)).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    localStorage.removeItem("homely.estimates.v1");

    // With the AI: its estimate, and the same buttons as Homely's own recipes.
    aiAvailable = true;
    await waitForElementToBeRemoved(() => screen.queryByRole("dialog", { name: /Leek Broth/ }));
    dialog = await openSoup();
    expect(await within(dialog).findByText(/about 250 kcal · 30 min · serves 2/)).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: /Log it without cooking mode/ }));
    const question = await screen.findByRole("dialog", { name: "How much Leek Broth did you eat?" });
    await userEvent.click(within(question).getByRole("radio", { name: "2" }));
    await userEvent.click(within(question).getByRole("button", { name: /Log meal/ }));
    await waitForElementToBeRemoved(question);
    expect(screen.getAllByRole("button", { name: /^Today: 500 of \d+ calories/ }).length).toBeGreaterThan(0);
    const saved = JSON.parse(localStorage.getItem("larder.v1")!);
    expect(saved.cookLog[0]).toMatchObject({ recipeId: "w-7", servingsEaten: 2 });
    expect(saved.generatedRecipes[0]).toMatchObject({ id: "w-7", calories: 250, web: { estimate: "ai" } });

    // Cooking mode works step by step, with a timer where a step says how long.
    dialog = await openSoup();
    await userEvent.click(within(dialog).getByRole("button", { name: "Cook this recipe" }));
    const cooking = await screen.findByRole("dialog", { name: "Cooking Leek Broth" });
    expect(within(cooking).getByText("Step 1 of 2")).toBeTruthy();
    await userEvent.click(within(cooking).getByRole("button", { name: "Next step" }));
    expect(await within(cooking).findByText(/20 min timer/)).toBeTruthy();
    expect(within(cooking).getByRole("button", { name: "Start timer" })).toBeTruthy();
  }, 15_000);

  it("splits an ingredient search into dishes built around it and dishes that also use it", async () => {
    saveFridge([]);
    render(<App />);
    await userEvent.type(screen.getByRole("searchbox", { name: "Search recipes" }), "eggs");
    const results = await screen.findByRole("region", { name: 'Results for "eggs"' });
    expect(within(results).getByRole("heading", { name: "Egg dishes" })).toBeTruthy();
    expect(within(results).getByRole("heading", { name: "Also uses eggs" })).toBeTruthy();

    await userEvent.click(within(results).getByRole("button", { name: "Egg dishes 3" }));
    expect(within(results).getByRole("button", { name: /Shakshuka/ })).toBeTruthy();
    expect(within(results).queryByRole("button", { name: /Banana Oat Pancakes/ })).toBeNull();

    await userEvent.click(within(results).getByRole("button", { name: "Also uses eggs 2" }));
    expect(within(results).getByRole("button", { name: /Banana Oat Pancakes/ })).toBeTruthy();
    expect(within(results).queryByRole("button", { name: /Shakshuka/ })).toBeNull();
  });

  it("comes back to the same step after a refresh", async () => {
    saveFridge([]);
    const saved = JSON.parse(localStorage.getItem("larder.v1")!);
    localStorage.setItem("larder.v1", JSON.stringify({ ...saved, cooking: { recipeId: "r15", stepIndex: 2, timers: [] } }));
    render(<App />);
    const cooking = await screen.findByRole("dialog", { name: "Cooking Shakshuka" });
    expect(within(cooking).getByText("Step 3 of 4")).toBeTruthy();
  });

  it("searches My Recipes' recommendations, adds matches from the web, and clears back to the full list", async () => {
    saveFridge([]);
    const shawarma = {
      idMeal: "900",
      strMeal: "Chicken Shawarma Plate",
      strCategory: "Chicken",
      strArea: "Lebanese",
      strInstructions: "Marinate the chicken.\nGrill it.",
      strIngredient1: "Chicken",
      strMeasure1: "500g",
      strIngredient2: "Garlic",
      strMeasure2: "2 cloves",
    };
    vi.stubGlobal("fetch", vi.fn(mealDbFetch([shawarma])));
    const { container } = render(<App />);
    await userEvent.click(within(container.querySelector(".sidebar") as HTMLElement).getByRole("button", { name: "My Recipes" }));
    // Only My Recipes' block has a search box (the dashboard's may still be fading out).
    const searchBox = await screen.findByRole("searchbox", { name: "Search recommended recipes" });
    const recommended = searchBox.closest("section") as HTMLElement;
    expect(within(recommended).getAllByRole("button", { name: /^Shakshuka/ }).length).toBeGreaterThan(0);

    await userEvent.type(searchBox, "chicken");
    // Homely's chicken dishes show at once; Shakshuka (no chicken) is filtered out.
    expect(within(recommended).getAllByRole("button", { name: /^Chicken Stir Fry/ }).length).toBeGreaterThan(0);
    expect(within(recommended).queryByRole("button", { name: /^Shakshuka/ })).toBeNull();
    // A chicken dish from the web joins them.
    expect(await within(recommended).findByRole("button", { name: /Chicken Shawarma Plate/ })).toBeTruthy();

    await userEvent.clear(searchBox);
    await userEvent.type(searchBox, "zzqx");
    const noResults = await within(recommended).findByText('No recipes for "zzqx" fit your diet and allergies.');
    await userEvent.click(within(noResults.closest(".empty-state") as HTMLElement).getByRole("button", { name: "Clear search" }));
    expect(within(recommended).getAllByRole("button", { name: /^Shakshuka/ }).length).toBeGreaterThan(0);
    vi.unstubAllGlobals();
  });

  it("keeps favorites, folders, recently viewed recipes, and typed-in recipes on My Recipes", async () => {
    saveFridge([]);
    const { container } = render(<App />);
    const sidebar = container.querySelector(".sidebar") as HTMLElement;
    await userEvent.click(within(sidebar).getByRole("button", { name: "My Recipes" }));
    const quickFolder = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}`) });
    expect((await screen.findByRole("button", { name: /^Favorites/ })).textContent).toContain("0 recipes");
    // The AI recipe panel sits in the side panel on this tab.
    expect(within(container.querySelector(".side-column") as HTMLElement).getByRole("heading", { name: "Create tailored recipes" })).toBeTruthy();

    // Favorite Shakshuka and save it to a new folder.
    const recommended = screen.getByRole("region", { name: "Recommended for you" });
    await userEvent.click(within(recommended).getAllByRole("button", { name: /^Shakshuka/ })[0]);
    let dialog = screen.getByRole("dialog", { name: /Shakshuka/ });
    await userEvent.click(within(dialog).getByRole("button", { name: "Favorite" }));
    expect(within(dialog).getByRole("button", { name: "Favorited" }).getAttribute("aria-pressed")).toBe("true");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save to folder" }));
    const picker = await screen.findByRole("dialog", { name: "Save Shakshuka to a folder" });
    await userEvent.type(within(picker).getByLabelText("New folder name"), "Breakfast");
    await userEvent.click(within(picker).getByRole("button", { name: "Create" }));
    expect((within(picker).getByRole("checkbox", { name: "Breakfast" }) as HTMLInputElement).checked).toBe(true);
    await userEvent.click(within(picker).getByRole("button", { name: "Done" }));
    await waitForElementToBeRemoved(() => screen.queryByRole("dialog", { name: "Save Shakshuka to a folder" }));
    dialog = screen.getByRole("dialog", { name: /Shakshuka/ });
    expect(within(dialog).getByRole("button", { name: "In 1 folder" })).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitForElementToBeRemoved(() => screen.queryByRole("dialog", { name: /Shakshuka/ }));

    expect(quickFolder("Favorites").textContent).toContain("1 recipe");
    expect(quickFolder("Recently viewed").textContent).toContain("1 recipe");
    await userEvent.click(screen.getByRole("button", { name: /^Breakfast/ }));
    expect(within(screen.getByRole("region", { name: "Breakfast" })).getByRole("button", { name: /^Shakshuka/ })).toBeTruthy();

    // Add two more at once: one found by searching, one picked from the full list.
    await userEvent.click(screen.getByRole("button", { name: "Add recipes" }));
    const adder = await screen.findByRole("dialog", { name: "Add recipes to Breakfast" });
    const shakshukaBox = within(adder).getByRole("checkbox", { name: /Shakshuka/ }) as HTMLInputElement;
    expect(shakshukaBox.checked && shakshukaBox.disabled).toBe(true);
    await userEvent.type(within(adder).getByRole("searchbox", { name: "Search recipes to add" }), "overnight");
    await userEvent.click(within(adder).getByRole("checkbox", { name: /Overnight Oats/ }));
    await userEvent.clear(within(adder).getByRole("searchbox", { name: "Search recipes to add" }));
    await userEvent.click(within(adder).getByRole("checkbox", { name: /Veggie Omelette/ }));
    await userEvent.click(within(adder).getByRole("button", { name: "Favorites 1" }));
    expect(within(adder).getAllByRole("checkbox")).toHaveLength(1);
    await userEvent.click(within(adder).getByRole("button", { name: "Add 2 recipes" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Add recipes to Breakfast" })).toBeNull());
    expect(screen.getByText(/Added 2 recipes to Breakfast/)).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "Breakfast" })).getByText("3 recipes")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Back to My Recipes" }));

    // Type in a recipe of your own; it opens, ready to cook.
    await userEvent.click(screen.getByRole("button", { name: "Import my own recipe" }));
    const importDialog = await screen.findByRole("dialog", { name: "Import a recipe" });
    await userEvent.click(within(importDialog).getByRole("button", { name: /Type it in/ }));
    const form = await screen.findByRole("form", { name: "Type in your recipe" });
    await userEvent.click(within(form).getByRole("button", { name: /Save recipe/ }));
    expect(within(form).getByText("Give your recipe a name.")).toBeTruthy();
    await userEvent.type(within(form).getByLabelText("Recipe name"), "Grandma's Rice");
    await userEvent.type(within(form).getByLabelText("Ingredients, one per line"), "2 cups rice{Enter}1 onion");
    await userEvent.type(within(form).getByLabelText("Steps, one per line"), "Simmer for 15 minutes.");
    await userEvent.click(within(form).getByRole("button", { name: /Save recipe/ }));
    const own = await screen.findByRole("dialog", { name: /Grandma's Rice/ });
    expect(within(own).getByText("2 cups")).toBeTruthy();
    expect(within(own).getByRole("button", { name: "Cook this recipe" })).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("larder.v1")!)).toMatchObject({
      favorites: ["r15"],
      folders: [{ name: "Breakfast", recipeIds: ["r8", "r2", "r15"] }],
      generatedRecipes: [{ name: "Grandma's Rice" }],
    });
  }, 20_000);

  it("suggests recipes to add to a folder from its theme, best fit and stock first, and Add moves one in", async () => {
    saveFridge([
      { name: "Oats", category: "Grains", quantity: 1, unit: "bag", days: 100 },
      { name: "Milk", category: "Dairy", quantity: 1, unit: "carton", days: 5 },
      { name: "Banana", category: "Produce", quantity: 3, unit: "count", days: 4 },
    ]);
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      if (String(input) !== "/api/folder-picks") return new Response("{}", { status: 200 });
      const picks = [
        { id: "r2", fit: 90, reason: "A classic warm breakfast" },
        { id: "r24", fit: 85, reason: "Sweet and filling for mornings" },
        { id: "r3", fit: 10, reason: "Not really breakfast" },
      ];
      return new Response(JSON.stringify({ picks }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const { container } = render(<App />);
    await userEvent.click(within(container.querySelector(".sidebar") as HTMLElement).getByRole("button", { name: "My Recipes" }));
    await userEvent.click(await screen.findByRole("button", { name: "New folder" }));
    await userEvent.type(screen.getByLabelText("New folder name"), "Breakfast");
    await userEvent.type(screen.getByLabelText("Description (optional)"), "Quick weekday mornings");
    await userEvent.click(screen.getByRole("button", { name: "Create" }));
    await userEvent.click(screen.getByRole("button", { name: /^Breakfast/ }));
    expect(screen.getByText("Quick weekday mornings")).toBeTruthy();

    const toAdd = await screen.findByRole("region", { name: "Recipes to add" });
    // Banana Oat Pancakes fit the theme and are mostly in stock, so they come first; a poor fit is left out.
    const names = await waitFor(() => {
      const shown = within(toAdd).getAllByRole("button", { name: /^Add .* to Breakfast$/ }).map((button) => button.getAttribute("aria-label"));
      expect(shown.length).toBeGreaterThan(0);
      return shown;
    });
    expect(names).toEqual(["Add Banana Oat Pancakes to Breakfast", "Add Veggie Omelette to Breakfast"]);
    expect(within(toAdd).getByText("Sweet and filling for mornings")).toBeTruthy();
    const sent = JSON.parse(fetchMock.mock.calls.find(([url]) => url === "/api/folder-picks")![1]!.body as string);
    expect(sent).toMatchObject({ name: "Breakfast", description: "Quick weekday mornings", inFolder: [] });

    await userEvent.click(within(toAdd).getByRole("button", { name: "Add Banana Oat Pancakes to Breakfast" }));
    expect(within(screen.getByRole("region", { name: "Breakfast" })).getByRole("button", { name: /^Banana Oat Pancakes/ })).toBeTruthy();
    expect(within(toAdd).queryByRole("button", { name: "Add Banana Oat Pancakes to Breakfast" })).toBeNull();
    // The picks were saved, so adding one didn't ask the AI again.
    expect(fetchMock.mock.calls.filter(([url]) => url === "/api/folder-picks")).toHaveLength(1);
  });

  it("imports a recipe from a website, letting you check it before saving", async () => {
    saveFridge([]);
    const imported = {
      name: "Easy pancakes",
      cuisine: "Breakfast",
      servings: 4,
      minutes: 20,
      calories: 180,
      ingredients: ["100g plain flour", "2 large eggs", "300ml milk"],
      steps: ["Whisk to a smooth batter.", "Fry for 1 minute on each side."],
    };
    const libraryFetch = mealDbFetch();
    const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      if (String(input) === "/api/import") return new Response(JSON.stringify(imported), { status: 200 });
      if (String(input) === "/api/photos") return new Response(JSON.stringify({ photos: [null] }), { status: 200 });
      return libraryFetch(input);
    });
    vi.stubGlobal("fetch", fetchMock);
    const { container } = render(<App />);
    await userEvent.click(within(container.querySelector(".sidebar") as HTMLElement).getByRole("button", { name: "My Recipes" }));
    await userEvent.click(await screen.findByRole("button", { name: "Import my own recipe" }));
    await userEvent.click(within(await screen.findByRole("dialog", { name: "Import a recipe" })).getByRole("button", { name: /From a website/ }));

    const dialog = await screen.findByRole("dialog", { name: "Import from a website" });
    await userEvent.click(within(dialog).getByRole("button", { name: /Import recipe/ }));
    expect(within(dialog).getByRole("alert").textContent).toMatch(/Paste a link/);
    await userEvent.type(within(dialog).getByLabelText("Recipe link"), "https://www.bbcgoodfood.com/recipes/easy-pancakes");
    await userEvent.click(within(dialog).getByRole("button", { name: /Import recipe/ }));

    const form = await screen.findByRole("form", { name: "Check your recipe" });
    expect(within(form).getByText(/filled this in from the website/)).toBeTruthy();
    expect((within(form).getByLabelText("Recipe name") as HTMLInputElement).value).toBe("Easy pancakes");
    expect((within(form).getByLabelText("Ingredients, one per line") as HTMLTextAreaElement).value).toBe("100g plain flour\n2 large eggs\n300ml milk");
    const sent = JSON.parse(fetchMock.mock.calls.find(([url]) => url === "/api/import")![1]!.body as string);
    expect(sent).toEqual({ kind: "website", url: "https://www.bbcgoodfood.com/recipes/easy-pancakes" });

    await userEvent.clear(within(form).getByLabelText("Recipe name"));
    await userEvent.type(within(form).getByLabelText("Recipe name"), "Sunday pancakes");
    await userEvent.click(within(form).getByRole("button", { name: /Save recipe/ }));
    const saved = await screen.findByRole("dialog", { name: /Sunday pancakes/ });
    expect(within(saved).getByText("100 g")).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("larder.v1")!).generatedRecipes[0]).toMatchObject({ name: "Sunday pancakes", servings: 4, time: 20, calories: 180 });
    vi.unstubAllGlobals();
  }, 20_000);

  it("opens Preferences on phones from the header, not the bottom bar", async () => {
    saveFridge([]);
    const { container } = render(<App />);
    const bottomBar = container.querySelector(".bottom-nav") as HTMLElement;
    expect(within(bottomBar).queryByRole("button", { name: /Settings|Preferences/ })).toBeNull();
    const header = container.querySelector(".mobile-header") as HTMLElement;
    await userEvent.click(within(header).getByRole("button", { name: "Preferences" }));
    expect(await screen.findByLabelText("Daily calorie goal")).toBeTruthy();
    expect(within(header).getByRole("button", { name: "Preferences" }).getAttribute("aria-current")).toBe("page");
  });

  it("rejects an impossible calorie goal in Preferences", async () => {
    saveFridge([]);
    render(<App />);
    await userEvent.click(screen.getAllByRole("button", { name: /Preferences|Settings/ })[0]);
    const calories = await screen.findByLabelText("Daily calorie goal");
    await userEvent.clear(calories);
    await userEvent.type(calories, "50");
    await userEvent.click(screen.getByRole("button", { name: "Save preferences" }));
    expect(screen.getByRole("alert").textContent).toMatch(/between 800 and 6,000/);
  });

  it("lets you pick several goals in Preferences, but always keeps at least one", async () => {
    saveFridge([]);
    const { container } = render(<App />);
    await userEvent.click(screen.getAllByRole("button", { name: /Preferences|Settings/ })[0]);
    const goals = await screen.findByRole("group", { name: "Your goals" });
    const protein = within(goals).getByRole("checkbox", { name: /Increase Protein/ });
    await userEvent.click(protein);
    expect(protein.getAttribute("aria-checked")).toBe("true");
    await userEvent.click(within(goals).getByRole("checkbox", { name: /Reduce Sugar/ }));
    await userEvent.click(within(goals).getByRole("checkbox", { name: /Eat Healthier/ }));
    await userEvent.click(protein);
    expect(protein.getAttribute("aria-checked")).toBe("false");
    await userEvent.click(screen.getByRole("button", { name: "Save preferences" }));
    expect(JSON.parse(localStorage.getItem("larder.v1")!).settings.goals).toEqual(["Reduce Sugar", "Eat Healthier"]);
    expect(container.querySelector(".profile-chip")?.textContent).toContain("Reduce Sugar +1");
  });

  it("saves a calorie goal that isn't a multiple of 50", async () => {
    saveFridge([]);
    render(<App />);
    await userEvent.click(screen.getAllByRole("button", { name: /Preferences|Settings/ })[0]);
    const calories = await screen.findByLabelText("Daily calorie goal");
    await userEvent.clear(calories);
    await userEvent.type(calories, "2230");
    await userEvent.click(screen.getByRole("button", { name: "Save preferences" }));
    expect(screen.getByText("Saved ✓")).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("larder.v1")!).settings.calorieGoal).toBe(2230);
  });
});

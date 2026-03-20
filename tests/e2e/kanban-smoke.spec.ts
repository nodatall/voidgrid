import { expect, test, type Locator, type Page } from "@playwright/test";

type Credentials = {
  name: string;
  email: string;
  password: string;
};

test.describe.configure({ mode: "serial" });

function uniqueSuffix() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function projectLink(page: Page, projectName: string) {
  return page.getByRole("link", {
    name: new RegExp(escapeRegExp(projectName), "i")
  });
}

function columnSection(page: Page, columnName: string) {
  return page
    .getByRole("button", {
      name: columnName
    })
    .locator("xpath=ancestor::section[1]");
}

function taskButton(page: Page, taskTitle: string) {
  return page.getByRole("button", {
    name: new RegExp(`^${escapeRegExp(taskTitle)}\\b`, "i")
  });
}

async function registerUser(page: Page, credentials: Credentials) {
  await page.goto("/register");
  await page.getByLabel("Name").fill(credentials.name);
  await page.getByLabel("Email").fill(credentials.email);
  await page.getByLabel("Password").fill(credentials.password);
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(
    page.getByRole("heading", { level: 1, name: "Projects" })
  ).toBeVisible();
}

async function openProject(page: Page, projectName: string) {
  await projectLink(page, projectName).click();
  await expect(
    page.getByRole("heading", { level: 1, name: projectName })
  ).toBeVisible();
}

async function createProject(page: Page, projectName: string) {
  await page.getByRole("button", { name: "Create project" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Project name").fill(projectName);
  await dialog.getByLabel("Description").fill("Playwright smoke coverage project");
  await dialog.getByRole("button", { name: "Create project" }).click();

  await expect(projectLink(page, projectName)).toBeVisible();
  await openProject(page, projectName);
}

async function addMember(page: Page, email: string) {
  await page.getByRole("button", { name: "Open project members" }).click();
  await page.getByLabel("Member email").fill(email);
  await page.getByRole("button", { name: "Add member" }).click();
  await expect(page.getByText(email)).toBeVisible();
  await page.getByRole("button", { name: "Close members dialog" }).click();
}

async function createTask(
  page: Page,
  taskTitle: string,
  dueDate: string,
  ownerName: string,
  memberName: string
) {
  await columnSection(page, "To Do")
    .getByRole("button", { name: "New task in To Do" })
    .click();

  await expect(
    page.getByRole("heading", { level: 2, name: "Create task" })
  ).toBeVisible();

  await page.getByLabel("Task title").fill(taskTitle);
  await page.getByLabel("Description").fill("Cover the MVP board flow end to end.");
  await page.getByLabel("Due date").fill(dueDate);
  for (const assigneeName of new Set([ownerName, memberName])) {
    await page
      .getByRole("checkbox", {
        name: new RegExp(escapeRegExp(assigneeName), "i")
      })
      .check();
  }
  await page.getByRole("button", { name: "Create task" }).click();

  await expect(taskButton(page, taskTitle)).toBeVisible();
}

async function addSubtask(page: Page, taskTitle: string, subtaskTitle: string) {
  await taskButton(page, taskTitle).click();

  await expect(
    page.getByRole("heading", {
      level: 2,
      name: new RegExp(`Edit ${escapeRegExp(taskTitle)}`, "i")
    })
  ).toBeVisible();

  await page.getByLabel("Subtasks").fill(subtaskTitle);
  await page.getByRole("button", { name: "Add subtask" }).click();
  await expect(page.locator(`input[value="${subtaskTitle}"]`)).toBeVisible();
  await page.getByRole("button", { name: "Close task editor" }).click();
}

async function dragTaskToColumn(page: Page, taskTitle: string, targetColumnName: string) {
  const taskMatcher = new RegExp(`^${escapeRegExp(taskTitle)}\\b`, "i");

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const task = taskButton(page, taskTitle).first();
    const targetColumn = columnSection(page, targetColumnName);
    const targetBody = targetColumn.locator("[data-board-column-body-id]").first();
    const emptyState = targetBody.getByText("No tasks in this column yet.");
    const target = (await emptyState.count()) ? emptyState : targetBody;

    const taskBox = await task.boundingBox();
    const targetBox = await target.boundingBox();

    expect(taskBox).not.toBeNull();
    expect(targetBox).not.toBeNull();

    await page.mouse.move(taskBox!.x + taskBox!.width / 2, taskBox!.y + 36);
    await page.mouse.down();
    await page.mouse.move(taskBox!.x + taskBox!.width / 2 + 12, taskBox!.y + 52, {
      steps: 4
    });
    await page.mouse.move(
      targetBox!.x + targetBox!.width / 2,
      targetBox!.y + targetBox!.height / 2,
      { steps: 24 }
    );
    await page.mouse.up();

    const movedCard = targetColumn.getByRole("button", {
      name: taskMatcher
    });

    if (await movedCard.count()) {
      await expect(movedCard).toBeVisible();
      return;
    }
  }

  await expect(
    columnSection(page, targetColumnName).getByRole("button", {
      name: taskMatcher
    })
  ).toBeVisible();
}

async function expectTaskInColumn(page: Page, columnName: string, taskTitle: string) {
  await expect(
    columnSection(page, columnName).getByRole("button", {
      name: new RegExp(`^${escapeRegExp(taskTitle)}\\b`, "i")
    })
  ).toBeVisible();
}

async function expectTaskOrder(page: Page, columnName: string, titles: string[]) {
  const column = columnSection(page, columnName);
  const tasks = column.locator("[data-board-task-id] p.text-base");

  await expect
    .poll(async () => tasks.allTextContents(), {
      message: `Expected ${columnName} task order to be ${titles.join(" -> ")}`
    })
    .toEqual(titles);
}

async function dragTaskWithinColumn(
  page: Page,
  sourceTask: string,
  targetTask: string
): Promise<{
  beforeSource: { x: number; y: number; width: number; height: number };
  beforeTarget: { x: number; y: number; width: number; height: number };
  duringSource: { x: number; y: number; width: number; height: number };
  duringTarget: { x: number; y: number; width: number; height: number };
  pointer: { x: number; y: number };
}> {
  const source = taskButton(page, sourceTask).first();
  const target = taskButton(page, targetTask).first();

  const beforeSource = await source.boundingBox();
  const beforeTarget = await target.boundingBox();

  expect(beforeSource).not.toBeNull();
  expect(beforeTarget).not.toBeNull();

  const pointer = {
    x: beforeSource!.x + 28,
    y: beforeTarget!.y + 12
  };

  await page.mouse.move(pointer.x, beforeSource!.y + 28);
  await page.mouse.down();
  await page.mouse.move(pointer.x, pointer.y, { steps: 18 });
  await page.waitForTimeout(160);

  const duringSource = await source.boundingBox();
  const duringTarget = await target.boundingBox();

  expect(duringSource).not.toBeNull();
  expect(duringTarget).not.toBeNull();

  await page.mouse.up();

  return {
    beforeSource: beforeSource!,
    beforeTarget: beforeTarget!,
    duringSource: duringSource!,
    duringTarget: duringTarget!,
    pointer
  };
}

test("covers the two-user Kanban MVP smoke flow", async ({ browser }) => {
  test.setTimeout(120_000);

  const runId = uniqueSuffix();
  const owner = {
    name: "Smoke Owner",
    email: `owner-${runId}@voidgrid.dev`,
    password: "password123"
  };
  const member = {
    name: "Smoke Member",
    email: `member-${runId}@voidgrid.dev`,
    password: "password123"
  };
  const projectName = `Smoke Project ${runId}`;
  const taskTitle = `Smoke Task ${runId}`;
  const subtaskTitle = "Confirm realtime sync";

  const ownerContext = await browser.newContext();
  const memberContext = await browser.newContext();
  const ownerPage = await ownerContext.newPage();
  const memberPage = await memberContext.newPage();

  try {
    await registerUser(ownerPage, owner);
    await registerUser(memberPage, member);

    await createProject(ownerPage, projectName);
    await addMember(ownerPage, member.email);
    await createTask(ownerPage, taskTitle, "2026-03-20", owner.name, member.name);
    await addSubtask(ownerPage, taskTitle, subtaskTitle);

    await memberPage.goto("/");
    await expect(projectLink(memberPage, projectName)).toBeVisible();
    await openProject(memberPage, projectName);

    await expectTaskInColumn(memberPage, "To Do", taskTitle);

    await dragTaskToColumn(ownerPage, taskTitle, "In Progress");

    await expectTaskInColumn(ownerPage, "In Progress", taskTitle);
    await expectTaskInColumn(memberPage, "In Progress", taskTitle);

    await ownerPage.reload();

    await expect(
      ownerPage.getByRole("heading", { level: 1, name: projectName })
    ).toBeVisible();
    await expectTaskInColumn(ownerPage, "In Progress", taskTitle);

    await expect(
      ownerPage.getByRole("button", {
        name: new RegExp(`${escapeRegExp(taskTitle)}.*Due Mar 20.*0/1 subtasks`, "i")
      })
    ).toBeVisible();
  } finally {
    await ownerContext.close();
    await memberContext.close();
  }
});

test("keeps task drags anchored and previews reorder before drop", async ({ page }) => {
  test.setTimeout(120_000);

  const runId = uniqueSuffix();
  const owner = {
    name: "Drag Owner",
    email: `drag-owner-${runId}@voidgrid.dev`,
    password: "password123"
  };
  const projectName = `Drag Project ${runId}`;
  const firstTask = `Task One ${runId}`;
  const secondTask = `Task Two ${runId}`;

  await registerUser(page, owner);
  await createProject(page, projectName);
  await createTask(page, firstTask, "2026-03-20", owner.name, owner.name);
  await createTask(page, secondTask, "2026-03-21", owner.name, owner.name);

  const dragResult = await dragTaskWithinColumn(page, secondTask, firstTask);

  expect(Math.abs(dragResult.duringSource.x - dragResult.pointer.x)).toBeLessThan(80);
  expect(dragResult.duringTarget.y).toBeGreaterThan(dragResult.beforeTarget.y + 40);

  await expectTaskOrder(page, "To Do", [secondTask, firstTask]);

  await dragTaskToColumn(page, firstTask, "In Progress");
  await expectTaskInColumn(page, "In Progress", firstTask);
});

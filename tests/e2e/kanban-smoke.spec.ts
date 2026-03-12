import { expect, test, type Page } from "@playwright/test";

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

function columnSection(page: Page, columnName: string) {
  return page
    .getByRole("heading", {
      level: 2,
      name: columnName
    })
    .locator("xpath=ancestor::section[1]");
}

async function getBoardColumnNames(page: Page) {
  return page.locator(".board-scroll section h2").allTextContents();
}

async function registerUser(page: Page, credentials: Credentials) {
  await page.goto("/register");
  await page.getByLabel("Name").fill(credentials.name);
  await page.getByLabel("Email").fill(credentials.email);
  await page.getByLabel("Password").fill(credentials.password);
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(
    page.getByRole("heading", { level: 1, name: "Your projects" })
  ).toBeVisible();
}

async function openProject(page: Page, projectName: string) {
  await page.getByRole("link", { name: `Open ${projectName}` }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: projectName })
  ).toBeVisible();
}

async function createProject(page: Page, projectName: string) {
  await page.getByLabel("Project name").fill(projectName);
  await page.getByLabel("Description").fill("Playwright smoke coverage project");
  await page.getByRole("button", { name: "Create project" }).click();

  await expect(
    page.getByRole("link", { name: `Open ${projectName}` })
  ).toBeVisible();

  await openProject(page, projectName);
}

async function addMember(page: Page, email: string) {
  await page.getByLabel("Member email").fill(email);
  await page.getByRole("button", { name: "Add member" }).click();
  await expect(page.getByText(email)).toBeVisible();
}

async function createTask(
  page: Page,
  taskTitle: string,
  dueDate: string,
  ownerName: string,
  memberName: string
) {
  await columnSection(page, "To Do").getByRole("button", { name: "New task" }).click();

  await expect(
    page.getByRole("heading", { level: 2, name: "Create task" })
  ).toBeVisible();

  await page.getByLabel("Task title").fill(taskTitle);
  await page.getByLabel("Description").fill("Cover the MVP board flow end to end.");
  await page.getByLabel("Due date").fill(dueDate);
  await page.getByLabel(new RegExp(escapeRegExp(ownerName), "i")).check();
  await page.getByLabel(new RegExp(escapeRegExp(memberName), "i")).check();
  await page.getByRole("button", { name: "Create task" }).click();

  await expect(
    columnSection(page, "To Do").getByRole("button", {
      name: new RegExp(escapeRegExp(taskTitle), "i")
    })
  ).toBeVisible();
}

async function addSubtask(page: Page, taskTitle: string, subtaskTitle: string) {
  await page.getByRole("button", { name: new RegExp(escapeRegExp(taskTitle), "i") }).click();

  await expect(
    page.getByRole("heading", {
      level: 2,
      name: new RegExp(`Edit ${escapeRegExp(taskTitle)}`, "i")
    })
  ).toBeVisible();

  await page.getByLabel("Subtasks").fill(subtaskTitle);
  await page.getByRole("button", { name: "Add subtask" }).click();
  await expect(page.locator(`input[value="${subtaskTitle}"]`)).toBeVisible();
  await page.getByRole("button", { name: "Close" }).click();

  await expect(
    page.getByRole("heading", {
      level: 2,
      name: new RegExp(`Edit ${escapeRegExp(taskTitle)}`, "i")
    })
  ).toHaveCount(0);
}

async function dragTaskToColumn(page: Page, taskTitle: string, targetColumnName: string) {
  const taskMatcher = new RegExp(escapeRegExp(taskTitle), "i");

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const taskCard = page.getByRole("button", {
      name: taskMatcher
    }).first();
    const targetColumn = columnSection(page, targetColumnName);
    const targetEmptyState = targetColumn.getByText("No tasks in this column yet.");
    const targetDropZone = (await targetEmptyState.count()) ? targetEmptyState : targetColumn;

    await expect(taskCard).toBeVisible();

    if (await targetEmptyState.count()) {
      await taskCard.dragTo(targetEmptyState);
    }

    const taskBox = await taskCard.boundingBox();
    const targetBox = await targetDropZone.boundingBox();

    expect(taskBox).not.toBeNull();
    expect(targetBox).not.toBeNull();

    await page.mouse.move(taskBox!.x + taskBox!.width / 2, taskBox!.y + 40);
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

    if (await page.getByText("Authentication is required.").count()) {
      await page.reload();
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    }
  }

  await expect(
    columnSection(page, targetColumnName).getByRole("button", {
      name: taskMatcher
    })
  ).toBeVisible();
}

async function dragColumnBefore(page: Page, sourceColumnName: string, targetColumnName: string) {
  const sourceHandle = columnSection(page, sourceColumnName).getByRole("button", {
    name: "Drag"
  });
  const targetColumn = columnSection(page, targetColumnName);
  const sourceBox = await sourceHandle.boundingBox();
  const targetBox = await targetColumn.boundingBox();

  expect(sourceBox).not.toBeNull();
  expect(targetBox).not.toBeNull();

  await page.mouse.move(
    sourceBox!.x + sourceBox!.width / 2,
    sourceBox!.y + sourceBox!.height / 2
  );
  await page.mouse.down();
  await page.mouse.move(targetBox!.x + 80, targetBox!.y + 30, { steps: 30 });
  await page.mouse.up();
}

async function expectTaskInColumn(page: Page, columnName: string, taskTitle: string) {
  await expect(
    columnSection(page, columnName).getByRole("button", {
      name: new RegExp(escapeRegExp(taskTitle), "i")
    })
  ).toBeVisible();
}

async function expectColumnOrder(page: Page, expected: string[]) {
  await expect
    .poll(async () => getBoardColumnNames(page), {
      message: `Expected board columns to be ${expected.join(" -> ")}`
    })
    .toEqual(expected);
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
    await expect(
      memberPage.getByRole("link", { name: `Open ${projectName}` })
    ).toBeVisible();
    await openProject(memberPage, projectName);

    await expectTaskInColumn(memberPage, "To Do", taskTitle);

    await dragTaskToColumn(ownerPage, taskTitle, "In Progress");

    await expectTaskInColumn(ownerPage, "In Progress", taskTitle);
    await expectTaskInColumn(memberPage, "In Progress", taskTitle);

    await dragColumnBefore(ownerPage, "Done", "To Do");

    await expectColumnOrder(ownerPage, ["Done", "To Do", "In Progress"]);
    await expectColumnOrder(memberPage, ["Done", "To Do", "In Progress"]);

    await ownerPage.reload();

    await expect(
      ownerPage.getByRole("heading", { level: 1, name: projectName })
    ).toBeVisible();
    await expectColumnOrder(ownerPage, ["Done", "To Do", "In Progress"]);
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

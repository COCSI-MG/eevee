import { render } from "@testing-library/react";
import { ModuleIcon } from "./module-icon";
import { MODULE_ICON_IDS } from '@cocsi-mg/eevee-learning-module-contracts';
it("renders approved manifest icon names with a safe fallback for legacy/unknown metadata", () => {
  const view = render(<ModuleIcon name="database" />);
  expect(view.container.querySelector("svg")).toHaveAttribute(
    "data-module-icon",
    "database",
  );
  expect(view.container.querySelector("svg")).toHaveAttribute(
    "aria-hidden",
    "true",
  );
  view.rerender(<ModuleIcon name="https://foreign.example/icon.svg" />);
  expect(view.container.querySelector("svg")).toHaveAttribute(
    "data-module-icon",
    "puzzle",
  );
  expect(view.container.querySelector("img")).toBeNull();
});

it('supports every icon declared by the shared manifest contract', () => {
  const view = render(<ModuleIcon />);
  for (const name of MODULE_ICON_IDS) {
    view.rerender(<ModuleIcon name={name} />);
    expect(view.container.querySelector('svg')).toHaveAttribute('data-module-icon', name);
  }
});

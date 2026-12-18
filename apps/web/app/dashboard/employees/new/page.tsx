import CreateEmployeeForm from "./form";

export default function NewEmployeePage() {
  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Create a custom AI employee</h1>
        <p className="text-sm text-muted-foreground">
          Give them a name, a role, and clear operating instructions. You can add
          knowledge, tools and channels after they're created.
        </p>
      </div>
      <CreateEmployeeForm />
    </div>
  );
}

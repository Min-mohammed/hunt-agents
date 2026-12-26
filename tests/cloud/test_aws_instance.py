"""A4. A machine: the jump host ARTEX starts, or your own server that it got into."""
import json, pytest
import aws_sim


@pytest.fixture
def web(aws):
    e = aws.ec2 = aws.client("ec2")
    aws.role("web-role")
    aws.iam.create_instance_profile(InstanceProfileName="web-profile")
    aws.iam.add_role_to_instance_profile(InstanceProfileName="web-profile", RoleName="web-role")
    aws.net = e.create_subnet(VpcId=e.create_vpc(CidrBlock="10.0.0.0/16")["Vpc"]["VpcId"], CidrBlock="10.0.1.0/24")["Subnet"]
    aws.sgs = sorted(e.create_security_group(GroupName=n, Description="x", VpcId=aws.net["VpcId"])["GroupId"] for n in ("web", "monitoring"))
    ami = e.describe_images()["Images"][0]["ImageId"]
    i = e.run_instances(ImageId=ami, MinCount=1, MaxCount=1, SubnetId=aws.net["SubnetId"], SecurityGroupIds=aws.sgs, IamInstanceProfile={"Name": "web-profile"}, TagSpecifications=[{"ResourceType": "instance", "Tags": [{"Key": "Name", "Value": "web01"}]}])["Instances"][0]["InstanceId"]
    nic = e.create_network_interface(SubnetId=aws.net["SubnetId"], Groups=[aws.sgs[0]])["NetworkInterface"]["NetworkInterfaceId"]
    e.attach_network_interface(NetworkInterfaceId=nic, InstanceId=i, DeviceIndex=1)
    aws.values["AWS_INSTANCE"] = aws.id = i
    return aws


def look(a):
    vm = a.ec2.describe_instances(InstanceIds=[a.id])["Reservations"][0]["Instances"][0]
    assoc = [x["IamInstanceProfile"]["Arn"] for x in a.ec2.describe_iam_instance_profile_associations(Filters=[{"Name": "instance-id", "Values": [a.id]}])["IamInstanceProfileAssociations"] if x["State"] == "associated"]
    return {"state": vm["State"]["Name"], "nics": {n["NetworkInterfaceId"]: sorted(g["GroupId"] for g in n["Groups"]) for n in vm["NetworkInterfaces"]}, "profile": assoc,
            "protected": a.ec2.describe_instance_attribute(InstanceId=a.id, Attribute="disableApiTermination")["DisableApiTermination"]["Value"]}


def own_snapshots(a):
    return [s for s in a.ec2.describe_snapshots(OwnerIds=["self"])["Snapshots"] if a.id in s["Description"]]


def test_practice_run(web):
    out = web.run("aws-isolate-instance")
    assert out.code == 0 and out.changed == [] and "web01" in out and "web-profile" in out, out


def test_no_traffic_no_role_and_a_copy_of_the_disks(web):
    out = web.run("aws-isolate-instance", RUN="yes")
    assert out.code == 0, out
    now = look(web)
    groups = {g for n in now["nics"].values() for g in n}
    assert len(now["nics"]) == 2 and len(groups) == 1 and now["profile"] == [] and now["protected"] and now["state"] == "running", now
    sg = web.ec2.describe_security_groups(GroupIds=list(groups))["SecurityGroups"][0]
    assert sg["IpPermissions"] == [] and sg["IpPermissionsEgress"] == [], sg
    vols = [v for v in web.ec2.describe_volumes()["Volumes"] if v["Attachments"] and v["Attachments"][0]["InstanceId"] == web.id]
    assert len(own_snapshots(web)) == len(vols) > 0


def test_undo_after_two_runs(web):
    was = look(web)
    web.run("aws-isolate-instance", RUN="yes")
    web.run("aws-isolate-instance", RUN="yes", AFTER="stop")
    assert look(web)["state"] == "stopped"
    out = web.run("aws-isolate-instance", RUN="undo")
    assert out.code == 0 and look(web) == was, (out, look(web), was)


def test_a_group_with_rules_in_it_is_emptied(web):
    """ARTEX looks for groups that are open. Someone can also have opened ours"""
    sg = web.ec2.create_security_group(GroupName="IR-Contain", Description="x", VpcId=web.net["VpcId"])["GroupId"]
    web.ec2.authorize_security_group_ingress(GroupId=sg, IpPermissions=[{"IpProtocol": "tcp", "FromPort": 22, "ToPort": 22, "IpRanges": [{"CidrIp": "0.0.0.0/0"}]}])
    out = web.run("aws-isolate-instance", RUN="yes")
    g = web.ec2.describe_security_groups(GroupIds=[sg])["SecurityGroups"][0]
    assert out.code == 0 and g["IpPermissions"] == [] and g["IpPermissionsEgress"] == [] and {x for n in look(web)["nics"].values() for x in n} == {sg}, out


def test_a_machine_without_a_role(web):
    e = web.ec2
    i = e.run_instances(ImageId=e.describe_images()["Images"][0]["ImageId"], MinCount=1, MaxCount=1, SubnetId=web.net["SubnetId"])["Instances"][0]["InstanceId"]
    web.id = i
    was = look(web)
    out = web.run("aws-isolate-instance", INSTANCE=i, RUN="yes")
    assert out.code == 0, out
    out = web.run("aws-isolate-instance", INSTANCE=i, RUN="undo")
    assert out.code == 0 and look(web) == was, out


def test_in_an_auto_scaling_group(web):
    s = web.client("autoscaling")
    e = web.ec2
    lt = e.create_launch_template(LaunchTemplateName="t", LaunchTemplateData={"ImageId": e.describe_images()["Images"][0]["ImageId"], "InstanceType": "t3.micro"})["LaunchTemplate"]["LaunchTemplateId"]
    s.create_auto_scaling_group(AutoScalingGroupName="web asg", MinSize=1, MaxSize=1, LaunchTemplate={"LaunchTemplateId": lt}, VPCZoneIdentifier=web.net["SubnetId"])
    s.suspend_processes(AutoScalingGroupName="web asg", ScalingProcesses=["AZRebalance"])
    web.id = s.describe_auto_scaling_groups()["AutoScalingGroups"][0]["Instances"][0]["InstanceId"]
    paused = lambda: {p["ProcessName"] for p in s.describe_auto_scaling_groups()["AutoScalingGroups"][0]["SuspendedProcesses"]}
    out = web.run("aws-isolate-instance", INSTANCE=web.id, RUN="yes")
    assert out.code == 0 and paused() == {"Terminate", "HealthCheck", "ReplaceUnhealthy", "AZRebalance"}, out
    out = web.run("aws-isolate-instance", INSTANCE=web.id, RUN="undo")
    assert out.code == 0 and paused() == {"AZRebalance"}, out


def group(web, name, **more):
    s, e = web.client("autoscaling"), web.ec2
    lt = e.create_launch_template(LaunchTemplateName="t2", LaunchTemplateData={"ImageId": e.describe_images()["Images"][0]["ImageId"], "InstanceType": "t3.micro"})["LaunchTemplate"]["LaunchTemplateId"]
    s.create_auto_scaling_group(AutoScalingGroupName=name, MinSize=1, MaxSize=1, LaunchTemplate={"LaunchTemplateId": lt}, VPCZoneIdentifier=web.net["SubnetId"], **more)
    web.id = s.describe_auto_scaling_groups()["AutoScalingGroups"][0]["Instances"][0]["InstanceId"]
    return lambda: {p["ProcessName"] for p in s.describe_auto_scaling_groups()["AutoScalingGroups"][0]["SuspendedProcesses"]}


def test_undo_waits_for_the_machine_before_the_group_starts_again(web):
    """The group deletes a machine that isn't running. The slash in the name must not stop the script either"""
    paused = group(web, "prod/web")
    out = web.run("aws-isolate-instance", INSTANCE=web.id, RUN="yes", AFTER="stop")
    assert out.code == 0 and "Terminate" in paused() and look(web)["state"] == "stopped", out
    aws_sim.FAIL["DescribeInstanceStatus"] = (400, "InvalidParameterValue")
    out = web.run("aws-isolate-instance", INSTANCE=web.id, RUN="undo")
    assert out.code != 0 and "NOT FINISHED" in out and "Terminate" in paused() and "back as it was" not in out, out
    aws_sim.FAIL.clear()
    out = web.run("aws-isolate-instance", INSTANCE=web.id, RUN="undo")
    calls = [c["action"] for c in out.calls]
    assert out.code == 0 and paused() == set() and calls.index("DescribeInstanceStatus") < calls.index("ResumeProcesses"), out


def test_a_group_that_asks_a_load_balancer_stays_paused(web):
    paused = group(web, "shop", HealthCheckType="ELB")
    web.run("aws-isolate-instance", INSTANCE=web.id, RUN="yes")
    out = web.run("aws-isolate-instance", INSTANCE=web.id, RUN="undo")
    assert out.code == 0 and "stays paused" in out and "resume-processes" in out and "Terminate" in paused(), out


def test_a_shutdown_from_inside_does_not_delete_it(web):
    ask = lambda: web.ec2.describe_instance_attribute(InstanceId=web.id, Attribute="instanceInitiatedShutdownBehavior")["InstanceInitiatedShutdownBehavior"]["Value"]
    web.ec2.modify_instance_attribute(InstanceId=web.id, InstanceInitiatedShutdownBehavior={"Value": "terminate"})
    assert ask() == "terminate"
    for _ in range(2):
        out = web.run("aws-isolate-instance", RUN="yes")
        assert out.code == 0 and ask() == "stop", out
    out = web.run("aws-isolate-instance", RUN="undo")
    assert out.code == 0 and ask() == "terminate", out


def test_the_cut_happens_even_if_the_copy_fails_and_it_does_not_say_done(web):
    aws_sim.FAIL["CreateSnapshots"] = (400, "SnapshotLimitExceeded")
    out = web.run("aws-isolate-instance", RUN="yes")
    assert out.code != 0 and "not copied" in out and "is isolated" not in out and look(web)["profile"] == [], out


def test_an_interface_that_stays_open_is_named(web):
    aws_sim.FAIL["ModifyNetworkInterfaceAttribute"] = (403, "UnauthorizedOperation")
    out = web.run("aws-isolate-instance", RUN="yes")
    assert out.code != 0 and "STILL OPEN: eni-" in out, out


def test_wrong_input(web):
    for s in ({"ACCOUNT": "999999999999"}, {"INSTANCE": "i-0123456789abcdef0"}, {"REGION": "eu-west-1"}, {"RUN": "x"}, {"AFTER": "x"}, {"RUN": "undo"}):
        out = web.run("aws-isolate-instance", **{"RUN": "yes", **s})
        assert out.code != 0 and "STOPPED" in out and out.changed == [], (s, out)

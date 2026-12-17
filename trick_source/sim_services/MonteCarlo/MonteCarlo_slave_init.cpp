#include "trick/MonteCarlo.hh"

#include "trick/command_line_protos.h"
#include "trick/message_proto.h"
#include "trick/message_type.h"
#include "trick/tc_proto.h"

#include <cerrno>
#include <cstring>
#include <libgen.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <sys/stat.h>

/** @par Detailed Design: */
int Trick::MonteCarlo::slave_init() {
    /** <ul><li> Construct the run directory. */
    run_directory = std::string(command_line_args_get_output_dir());

    if (access(run_directory.c_str(), F_OK) != 0) {
        if (mkdir(run_directory.c_str(), 0775) == -1) {
            if (verbosity >= MC_ERROR) {
                message_publish(MSG_ERROR, "Monte [%s:%d] Unable to create directory %s.\nTerminating.\n",
                            run_directory.c_str(), machine_name.c_str(), slave_id) ;
            }
            exit(-1);
        }
    }

    /** <li> Run the slave initialization jobs. */
    run_queue(&slave_init_queue, "in slave_init queue") ;

    /** <li> Initialize the sockets. */
    tc_error(&listen_device, 0);
    tc_error(&connection_device, 0);
    tc_init(&listen_device);
    listen_device.disable_handshaking = TC_COMM_TRUE;

    /** <li> Connect to the master and write the port over which we are listening for new runs. */
    connection_device.port = master_port;
    if (tc_connect(&connection_device) != TC_SUCCESS) {
        if (verbosity >= MC_ERROR) {
            message_publish(MSG_ERROR, "Monte [%s:%d] Failed to initialize communication sockets.\nTerminating.\n",
                            machine_name.c_str(), slave_id) ;
        }
        exit(-1);
    }

    if (verbosity >= MC_ALL) {
        message_publish(MSG_INFO, "Monte [%s:%d] Making initial connection with Master.\n",
                        machine_name.c_str(), slave_id) ;
    }

    /** <li> Record the master's address. execute_as_slave only accepts run dispatches from this address. */
    struct sockaddr_in master_sockaddr;
    socklen_t master_sockaddr_len = sizeof(master_sockaddr);
    memset(&master_sockaddr, 0, sizeof(master_sockaddr));
    if (getpeername(connection_device.socket, (struct sockaddr*)&master_sockaddr, &master_sockaddr_len) == 0)
    {
        master_addr = master_sockaddr.sin_addr;
    }
    else if (verify_master_addr && verbosity >= MC_ERROR)
    {
        message_publish(MSG_ERROR,
                        "Monte [%s:%d] Unable to determine Master address: %s. All run dispatches will be rejected.\n",
                        machine_name.c_str(), slave_id, strerror(errno));
    }

    int id = htonl(slave_id);
    tc_write(&connection_device, (char *)&id, (int)sizeof(id));

    char hostname[_POSIX_HOST_NAME_MAX] = {};
    gethostname(hostname, sizeof(hostname)-1);

    int num_bytes = htonl(strlen(hostname));
    tc_write(&connection_device, (char *)&num_bytes, (int)sizeof(num_bytes));
    tc_write(&connection_device, hostname, strlen(hostname));
    int listen_port = htonl(listen_device.port);
    tc_write(&connection_device, (char *)&listen_port, (int)sizeof(listen_port));
    tc_disconnect(&connection_device);

    return 0;
}
